package com.puppletrouble.app

import android.app.Application
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Button
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import androidx.room.Room
import androidx.room.withTransaction
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

class ProbeActivity : ComponentActivity() {
    private val probeModel: ProbeViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.light(android.graphics.Color.TRANSPARENT, android.graphics.Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.light(android.graphics.Color.TRANSPARENT, android.graphics.Color.TRANSPARENT),
        )
        setContent {
            MaterialTheme(colorScheme = lightColorScheme(
                primary = Color(0xFF604889),
                onPrimary = Color.White,
                background = Color(0xFFF4F1FA),
                surface = Color.White,
                onSurface = Color(0xFF262038),
                error = Color(0xFF8B1933),
            )) {
                ProbeScreen(probeModel)
            }
        }
    }
}

data class ProbeUiState(
    val records: List<ProbeRecord> = emptyList(),
    val status: String = "正在连接后端…",
    val busy: Boolean = false,
    val error: Boolean = false,
)

class ProbeViewModel(application: Application) : AndroidViewModel(application) {
    val baseUrl = if (Build.HARDWARE in setOf("ranchu", "goldfish")) {
        "http://10.0.2.2:8000"
    } else {
        "http://127.0.0.1:8000"
    }
    private val api = ProbeApi(baseUrl)
    private val database = Room.databaseBuilder(application, ProbeDatabase::class.java, "connectivity-cache.db").build()

    var state by mutableStateOf(ProbeUiState())
        private set

    init {
        sync()
    }

    fun sync(message: String? = null) {
        if (state.busy) return
        state = state.copy(busy = true, error = false, status = "正在连接后端…")
        viewModelScope.launch {
            var savedId: Long? = null
            try {
                state = state.copy(records = database.probes().recent())
                if (message != null) {
                    val saved = api.create(message)
                    savedId = saved.id
                    database.probes().save(listOf(saved))
                    state = state.copy(records = database.probes().recent())
                }

                val recent = api.recent()
                database.withTransaction {
                    database.probes().clear()
                    database.probes().save(recent)
                }
                val stored = database.probes().recent()
                val status = if (savedId == null) "已同步到本机 Room" else "已写入并读回记录 #$savedId"
                state = ProbeUiState(records = stored, status = status)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                val status = if (savedId == null) "联调未完成，保留最近的本地记录" else "记录 #$savedId 已写入后端，请刷新"
                state = state.copy(busy = false, error = true, status = status)
            }
        }
    }

    override fun onCleared() {
        database.close()
        super.onCleared()
    }
}

@Composable
private fun ProbeScreen(model: ProbeViewModel) {
    var message by rememberSaveable { mutableStateOf("来自 Android 的联调记录") }
    val state = model.state
    val trimmed = message.trim()

    Scaffold { padding ->
        LazyColumn(
            modifier = Modifier.fillMaxSize().padding(padding).imePadding().padding(horizontal = 20.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            item {
                Column(Modifier.padding(top = 16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("信手拈籁", style = MaterialTheme.typography.headlineLarge)
                    Text(model.baseUrl, style = MaterialTheme.typography.bodyMedium)
                }
            }
            item {
                OutlinedTextField(
                    modifier = Modifier.fillMaxWidth(),
                    value = message,
                    onValueChange = { message = it },
                    label = { Text("联调记录") },
                    singleLine = true,
                    isError = trimmed.length > 120,
                )
            }
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(onClick = { model.sync(trimmed) }, enabled = !state.busy && trimmed.length in 1..120) {
                        Text("写入数据库")
                    }
                    OutlinedButton(onClick = { model.sync() }, enabled = !state.busy) { Text("刷新") }
                }
            }
            item {
                Text(
                    state.status,
                    modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                    color = if (state.error) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary,
                )
            }
            item { Text("最近记录", style = MaterialTheme.typography.titleMedium) }
            if (state.records.isEmpty()) item { Text("还没有记录") }
            items(state.records, key = { it.id }) { record ->
                val source = if (record.source == "android") "Android" else "浏览器"
                Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                    HorizontalDivider()
                    Text("#${record.id} · $source", style = MaterialTheme.typography.labelLarge)
                    Text(record.message, style = MaterialTheme.typography.bodyLarge)
                }
            }
        }
    }
}
