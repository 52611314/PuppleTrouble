package com.puppletrouble.app

import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.RoomDatabase
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URI

@Entity(tableName = "cached_probes")
data class ProbeRecord(
    @PrimaryKey val id: Long,
    val source: String,
    val message: String,
    val createdAt: String,
)

@Dao
interface ProbeDao {
    @Query("SELECT * FROM cached_probes ORDER BY id DESC LIMIT 20")
    suspend fun recent(): List<ProbeRecord>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun save(records: List<ProbeRecord>)

    @Query("DELETE FROM cached_probes")
    suspend fun clear()
}

@Database(entities = [ProbeRecord::class], version = 1, exportSchema = false)
abstract class ProbeDatabase : RoomDatabase() {
    abstract fun probes(): ProbeDao
}

class ProbeApi(private val baseUrl: String) {
    suspend fun recent(): List<ProbeRecord> {
        val array = JSONArray(request())
        return List(array.length()) { index -> array.getJSONObject(index).toProbe() }
    }

    suspend fun create(message: String): ProbeRecord {
        val body = JSONObject().put("source", "android").put("message", message)
        return JSONObject(request(body)).toProbe()
    }

    private suspend fun request(body: JSONObject? = null): String = withContext(Dispatchers.IO) {
        val connection = URI("$baseUrl/api/v1/probes").toURL().openConnection() as HttpURLConnection
        connection.connectTimeout = 4_000
        connection.readTimeout = 6_000
        connection.instanceFollowRedirects = false
        try {
            if (body != null) {
                connection.requestMethod = "POST"
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", "application/json; charset=utf-8")
                connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            }
            val status = connection.responseCode
            if (status !in 200..299) throw IOException("HTTP $status")
            connection.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
        } finally {
            connection.disconnect()
        }
    }

    private fun JSONObject.toProbe() = ProbeRecord(
        id = getLong("id"),
        source = getString("source"),
        message = getString("message"),
        createdAt = getString("created_at"),
    )
}
