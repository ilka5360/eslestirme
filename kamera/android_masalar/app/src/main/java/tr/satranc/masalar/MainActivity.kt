package tr.satranc.masalar

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast

/** Coklu masa sayfasini gosterir. Isi YayinServisi yapar; bu ekran kapansa da yayin surer. */
class MainActivity : Activity() {
    private lateinit var web: WebView
    private lateinit var kok: FrameLayout
    private var sayfaGitti = false
    private var tamEkran: View? = null
    private var tamEkranGeri: WebChromeClient.CustomViewCallback? = null
    private val ana = Handler(Looper.getMainLooper())

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        acik = this
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        // startForegroundService degil: WebView'in ilk acilisi ana is parcacigini uzun tutarsa Android sure
        // asimindan uygulamayi kapatir. Ekran acikken startService yeter, servis kendini on plana alir.
        startService(Intent(this, YayinServisi::class.java))

        kok = FrameLayout(this)
        web = WebView(this)
        web.setBackgroundColor(0xFF161512.toInt())
        kok.addView(web, ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        setContentView(kok)
        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        web.settings.mediaPlaybackRequiresUserGesture = false      // uyari sesi
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, istek: WebResourceRequest): Boolean {
                // Sayfanin kendisi ve telefon sayfalari (http) burada, Lichess (https) tarayicida acilir
                if (istek.url.scheme == "http") return false
                disaridaAc(istek.url)
                return true
            }

            // Bellek azalinca Android yalniz sayfa surecini kapatabilir. true donmezse butun uygulama, yani yayin da kapanir.
            override fun onRenderProcessGone(view: WebView, ayrinti: RenderProcessGoneDetail): Boolean {
                sayfaGitti = true
                if (gorunuyor) recreate()
                return true
            }

            override fun onReceivedError(view: WebView, istek: WebResourceRequest, e: WebResourceError) {
                if (!istek.isForMainFrame) return
                if (istek.url.host == "127.0.0.1") {
                    ana.postDelayed({ sayfayiAc() }, 1000)
                } else {
                    Toast.makeText(this@MainActivity, "Telefona ulaşılamıyor.", Toast.LENGTH_LONG).show()
                    sayfayiAc()
                }
            }
        }
        web.webChromeClient = object : WebChromeClient() {      // onay pencereleri ve tam ekran video
            override fun onShowCustomView(v: View, geri: CustomViewCallback) {
                tamEkran = v
                tamEkranGeri = geri
                kok.addView(v, ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
            }

            override fun onHideCustomView() {
                tamEkran?.let { kok.removeView(it) }
                tamEkran = null
            }
        }
        web.setDownloadListener { url, _, _, _, _ -> disaridaAc(Uri.parse(url)) }
        web.loadDataWithBaseURL(null,       // loadData, icindeki # isaretinde metni keser
            "<body style='background:#161512;color:#e0e0e0;font:20px sans-serif;padding:2em'>Başlatılıyor...</body>",
            "text/html", "utf-8", null)
        sayfayiAc()
        izinler()
    }

    private fun sayfayiAc() {
        if (isDestroyed) return
        val adres = YayinServisi.adres
        val hata = YayinServisi.hata
        when {
            adres != null -> { web.loadUrl(adres); surumDenetle() }
            hata != null -> AlertDialog.Builder(this).setTitle("Program başlamadı").setMessage(hata)
                .setPositiveButton("Tamam", null).show()
            else -> ana.postDelayed({ sayfayiAc() }, 300)
        }
    }

    private fun surumDenetle() {
        val surum = Regex("Chrome/(\\d+)").find(web.settings.userAgentString)?.groupValues?.get(1)?.toInt() ?: return
        if (surum < 86) {
            AlertDialog.Builder(this).setTitle("Tabletin web bileşeni eski")
                .setMessage("Sayfa düzgün çalışmayabilir. Uygulama mağazasından \"Android System WebView\" uygulamasını güncelleyin (şu an sürüm $surum).")
                .setPositiveButton("Tamam", null).show()
        }
    }

    private fun disaridaAc(adres: Uri) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, adres))
        } catch (e: ActivityNotFoundException) {
            Toast.makeText(this, "Bu bağlantıyı açacak uygulama yok.", Toast.LENGTH_LONG).show()
        }
    }

    @SuppressLint("BatteryLife")
    private fun izinler() {
        if (Build.VERSION.SDK_INT >= 33) requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
        // Pil tasarrufu ekran kapaninca agi keser: bir kez izin istenir
        val ayar = getPreferences(MODE_PRIVATE)
        if (!getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(packageName)
            && !ayar.getBoolean("pil_soruldu", false)) {
            AlertDialog.Builder(this).setTitle("Ekran kapalıyken yayın")
                .setMessage("Ekran kapanınca da hamlelerin Lichess'e gitmesi için sonraki pencerede izin verin.")
                .setPositiveButton("Devam") { _, _ ->
                    ayar.edit().putBoolean("pil_soruldu", true).apply()
                    try {
                        startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:$packageName")))
                    } catch (e: ActivityNotFoundException) {
                        startActivity(Intent(Settings.ACTION_SETTINGS))
                    }
                }.setNegativeButton("Şimdi değil", null).show()
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        when {
            tamEkran != null -> tamEkranGeri?.onCustomViewHidden()
            web.url?.startsWith(YayinServisi.adres ?: "-") == false -> sayfayiAc()    // telefonun sayfasindan geri
            else -> moveTaskToBack(true)                                              // yayin surer
        }
    }

    override fun onStart() {
        super.onStart()
        gorunuyor = true
        if (sayfaGitti) recreate()
    }

    override fun onStop() { gorunuyor = false; super.onStop() }

    override fun onDestroy() {
        ana.removeCallbacksAndMessages(null)
        kok.removeView(web)
        web.destroy()
        if (acik === this) acik = null
        super.onDestroy()
    }

    companion object {
        @Volatile var gorunuyor = false
        @SuppressLint("StaticFieldLeak") var acik: MainActivity? = null
    }
}
