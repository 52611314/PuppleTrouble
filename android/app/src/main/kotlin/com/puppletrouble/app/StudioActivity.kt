package com.puppletrouble.app

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream

class StudioActivity : ComponentActivity() {
    private lateinit var webView: WebView
    private var microphoneRequest: PermissionRequest? = null
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private var pendingExport: ByteArray? = null

    private val microphone = registerForActivityResult(ActivityResultContracts.RequestPermission()) { allowed ->
        microphoneRequest?.let { request ->
            if (allowed) request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) else request.deny()
        }
        microphoneRequest = null
    }

    private val selectAudio = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        fileCallback?.onReceiveValue(uri?.let { arrayOf(it) })
        fileCallback = null
    }

    private val saveWav = registerForActivityResult(ActivityResultContracts.CreateDocument("audio/wav")) { uri ->
        val data = pendingExport
        pendingExport = null
        if (uri == null || data == null) {
            exportStatus("已取消 WAV 导出")
        } else {
            lifecycleScope.launch {
                val saved = withContext(Dispatchers.IO) {
                    try {
                        val stream = contentResolver.openOutputStream(uri)
                        stream?.use { it.write(data) }
                        stream != null
                    } catch (_: Exception) { false }
                }
                if (saved) exportStatus("WAV 已保存", tone = "success")
                else exportStatus("无法写入 WAV，请选择其他位置", error = true)
            }
        }
    }

    @Suppress("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val background = Color.rgb(209, 205, 238)
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = true
            isAppearanceLightNavigationBars = true
        }
        webView = WebView(this).apply {
            setBackgroundColor(background)
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = true
            settings.blockNetworkLoads = true
            addJavascriptInterface(ExportBridge(), "StudioHost")
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    if (request.isForMainFrame && allowedOrigin(request.url) && request.url.path == "/connectivity") {
                        startActivity(Intent(this@StudioActivity, ProbeActivity::class.java))
                        return true
                    }
                    return !allowedOrigin(request.url) || request.url.path != "/"
                }

                override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse {
                    val path = if (allowedOrigin(request.url)) request.url.path else null
                    val asset = when (path) {
                        "/" -> "studio.html" to "text/html"
                        "/assets/studio.css" -> "studio.css" to "text/css"
                        "/assets/studio.js" -> "studio.js" to "text/javascript"
                        "/assets/studio-ui.js" -> "studio-ui.js" to "text/javascript"
                        "/assets/workshops.js" -> "workshops.js" to "text/javascript"
                        "/assets/workshops.css" -> "workshops.css" to "text/css"
                        "/assets/audio.js" -> "audio.js" to "text/javascript"
                        "/assets/visuals.js" -> "visuals.js" to "text/javascript"
                        "/assets/material-symbols-rounded.woff2" -> "material-symbols-rounded.woff2" to "font/woff2"
                        else -> return WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", emptyMap(), ByteArrayInputStream(byteArrayOf()))
                    }
                    return WebResourceResponse(asset.second, "UTF-8", context.assets.open(asset.first))
                }
            }
            webChromeClient = object : WebChromeClient() {
                override fun onPermissionRequest(request: PermissionRequest) {
                    if (!allowedOrigin(request.origin) || PermissionRequest.RESOURCE_AUDIO_CAPTURE !in request.resources) {
                        request.deny()
                    } else if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                        request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                    } else {
                        microphoneRequest?.deny()
                        microphoneRequest = request
                        microphone.launch(Manifest.permission.RECORD_AUDIO)
                    }
                }

                override fun onPermissionRequestCanceled(request: PermissionRequest) {
                    if (microphoneRequest == request) microphoneRequest = null
                }

                override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                    fileCallback?.onReceiveValue(null)
                    fileCallback = callback
                    selectAudio.launch(arrayOf("audio/*"))
                    return true
                }
            }
        }
        val frame = FrameLayout(this)
        frame.setBackgroundColor(background)
        frame.addView(webView, FrameLayout.LayoutParams(-1, -1))
        setContentView(frame)
        ViewCompat.setOnApplyWindowInsetsListener(frame) { view, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime()
            )
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }
        ViewCompat.requestApplyInsets(frame)
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                webView.evaluateJavascript("window.dismissStudioOverlay?.() === true") { dismissed ->
                    if (dismissed == "true" || isDestroyed) return@evaluateJavascript
                    if (webView.canGoBack()) {
                        webView.goBack()
                    } else {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                    }
                }
            }
        })
        webView.loadUrl("https://$studioHost/")
    }

    override fun onStop() {
        webView.evaluateJavascript("window.stopStudioRecording?.()", null)
        super.onStop()
    }

    override fun onDestroy() {
        microphoneRequest?.deny()
        fileCallback?.onReceiveValue(null)
        webView.destroy()
        super.onDestroy()
    }

    private fun exportStatus(message: String, error: Boolean = false, tone: String = "info") {
        webView.evaluateJavascript("window.studioExportStatus(${JSONObject.quote(message)}, $error, ${JSONObject.quote(tone)})", null)
    }

    private fun allowedOrigin(uri: Uri) = uri.scheme == "https" && uri.host == studioHost && uri.port == -1

    private inner class ExportBridge {
        private var draft: ByteArrayOutputStream? = null

        @JavascriptInterface
        fun beginExport() { draft = ByteArrayOutputStream() }

        @JavascriptInterface
        fun appendExport(chunk: String) {
            val output = draft ?: return
            if (chunk.length > 24_000 || output.size() > 12_000_000) {
                draft = null
                return
            }
            output.write(Base64.decode(chunk, Base64.DEFAULT))
        }

        @JavascriptInterface
        fun finishExport(name: String) {
            val data = draft?.toByteArray()
            draft = null
            runOnUiThread {
                if (data == null || data.size < 44 || pendingExport != null) {
                    exportStatus("无法准备 WAV 导出", true)
                } else {
                    pendingExport = data
                    saveWav.launch(name)
                }
            }
        }
    }

    private companion object { const val studioHost = "studio.puppletrouble.local" }
}
