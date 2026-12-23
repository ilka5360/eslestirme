package tr.satranc.kamera

import android.Manifest
import android.app.Dialog
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.OpenableColumns
import android.provider.Settings
import android.util.Size
import android.view.Gravity
import android.view.WindowManager
import android.text.InputType
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.View
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.MediaController
import android.widget.PopupMenu
import android.widget.RadioButton
import android.widget.RadioGroup
import android.widget.ScrollView
import android.widget.SeekBar
import android.widget.Spinner
import android.widget.TextView
import android.widget.Toast
import android.widget.VideoView
import androidx.activity.result.contract.ActivityResultContracts
import androidx.annotation.RequiresApi
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.camera.core.AspectRatio
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.DynamicRange
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.video.FileOutputOptions
import androidx.camera.video.Quality
import androidx.camera.video.QualitySelector
import androidx.camera.video.Recorder
import androidx.camera.video.Recording
import androidx.camera.video.VideoCapture
import androidx.camera.video.VideoRecordEvent
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.LifecycleRegistry
import com.chaquo.python.PyObject
import com.chaquo.python.Python
import com.chaquo.python.android.AndroidPlatform
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.nio.ByteBuffer
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/**
 * Tek ekran: kamera ya da test videosu -> ortak Python hamle tanima kodu -> cizim + hamle listesi.
 * Hamle tanimanin kendisi Windows programiyla ayni Python kodudur (hamle_kayit.py, kamera.py, saat.py);
 * bu dosya yalniz goruntuyu verir, sonucu gosterir ve dugmeleri Python'a iletir.
 */
class MainActivity : AppCompatActivity() {

    private lateinit var kopru: PyObject
    private lateinit var goruntu: ImageView
    private lateinit var zoomCubugu: SeekBar
    private lateinit var zoomDeger: TextView
    private var kamera: Camera? = null
    private var uzakBilgi = JSONObject()
    private lateinit var dijital: TahtaGorunumu
    private lateinit var mesaj: TextView
    private lateinit var uyari: TextView
    private lateinit var hamleler: TextView
    private lateinit var hamleKaydirma: ScrollView
    private lateinit var baslaDugme: Button
    private var duraklatildi = false
    private var sonHamleMetni = ""
    private var terfiSorusu: AlertDialog? = null    // "hangi tas?" sorusu
    private var terfiSorulan = ""

    private val ana = Handler(Looper.getMainLooper())
    private var kameraSaglayici: ProcessCameraProvider? = null
    private var kameraYurutucu: ExecutorService? = null
    @Volatile private var videoCalisiyor = false
    private var calisiyor = false
    private var videoIlerleme = ""

    // Kamera ekrana degil takibe baglidir: Baslat'tan Durdur'a kadar, ekran kapaliyken de calisir (TakipServisi)
    private val kameraSahibi = object : LifecycleOwner {
        val omur = LifecycleRegistry(this)
        override val lifecycle: Lifecycle get() = omur
    }
    private var servisAcik = false
    private var gorunuyor = false
    private var sonYon = 0                    // ekran acikken telefonun yonu (kilit ekrani dondurebilir)

    // mac videosu
    private lateinit var videoDugme: Button
    private val videoKlasoru by lazy { File(getExternalFilesDir(null) ?: filesDir, "videolar") }
    private var videoYakala: VideoCapture<Recorder>? = null
    private var kayit: Recording? = null
    private var kayitIstendi = false          // kullanici baslatti ve henuz durdurmadi
    private var kayitOncekiMs = 0L            // biten parcalarin toplam suresi
    private var kayitMs = 0L
    private var kayitBoyut = 0L
    private var kayitHata: String? = null
    private var kayitHataZamani = 0L
    private var kayitBildirim = 0L
    private var videoGercekBoy = "720"        // kameranin verebildigi, istenene en yakin boy

    private val kameraIzni =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { verildi ->
            if (verildi) kameraBaslat() else uyar("Kamera izni verilmedi.")
        }

    private val videoSec =
        registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
            if (uri != null) videoBaslat(uri)
        }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)   // oyun boyunca ekran kapanmasin

        if (!Python.isStarted()) Python.start(AndroidPlatform(this))
        kopru = Python.getInstance().getModule("android_kopru")

        goruntu = findViewById(R.id.goruntu)
        dijital = findViewById(R.id.dijital_tahta)
        mesaj = findViewById(R.id.mesaj)
        uyari = findViewById(R.id.uyari)
        hamleler = findViewById(R.id.hamleler)
        hamleKaydirma = findViewById(R.id.hamle_kaydirma)
        baslaDugme = findViewById(R.id.basla_dugme)

        baslaDugme.setOnClickListener {
            if (calisiyor) hepsiniDurdur()
            else if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA)
                == PackageManager.PERMISSION_GRANTED
            ) kameraBaslat() else kameraIzni.launch(Manifest.permission.CAMERA)
        }
        findViewById<Button>(R.id.bul_dugme).setOnClickListener {
            if (!calisiyor) { uyar("Önce Başlat'a basın."); return@setOnClickListener }
            mesaj.text = "Tahta aranıyor, birkaç saniye sürebilir..."
            kopru.callAttr("komut", "tus", "b")
        }
        findViewById<Button>(R.id.geri_dugme).setOnClickListener {
            AlertDialog.Builder(this)
                .setMessage("Son kaydedilen hamle silinsin mi?")
                .setPositiveButton("Sil") { _, _ -> kopru.callAttr("komut", "tus", "u") }
                .setNegativeButton("Vazgeç", null)
                .show()
        }
        findViewById<Button>(R.id.diger_dugme).setOnClickListener { digerMenusu(it) }
        findViewById<Button>(R.id.ayarlar_dugme).setOnClickListener { ayarlariAc() }
        findViewById<Button>(R.id.sekme_tahta).setOnClickListener {
            dijital.visibility = View.VISIBLE; goruntu.visibility = View.GONE
            kopru.callAttr("goruntu_iste", false)
        }
        findViewById<Button>(R.id.sekme_kamera).setOnClickListener {
            dijital.visibility = View.GONE; goruntu.visibility = View.VISIBLE
            kopru.callAttr("goruntu_iste", true)
        }
        videoDugme = findViewById(R.id.video_dugme)
        videoDugme.setOnClickListener { if (kayitIstendi) videoKaydiDurdur() else videoKaydiBaslat() }
        findViewById<Button>(R.id.videolar_dugme).setOnClickListener { videolariGoster() }
        kopru.callAttr("video_hazirla", videoKlasoru.absolutePath)
        yarimKalanlariKurtar()
        zoomKur()
        ayarlariBildir()
        dijital.kareBasiliTutuldu = { kareMenusu(it) }
        uzakBilgi = try { JSONObject(kopru.callAttr("uzak_baslat", filesDir.absolutePath, 8080).toString()) }
                    catch (e: Exception) { JSONObject().put("hata", e.message) }
        oyuncuAdlariniGoster()

        ana.post(ekraniGuncelle)
        guncellemeDenetle(elle = false)
    }

    /** Yeni surum var mi (guncelleme.py)? Acilista sessiz; hata ve "guncel" bilgisi yalniz elle denetimde. */
    private fun guncellemeDenetle(elle: Boolean) {
        @Suppress("DEPRECATION")
        val kod = packageManager.getPackageInfo(packageName, 0).versionCode
        Thread {
            val y = try {
                JSONObject(Python.getInstance().getModule("guncelleme")
                    .callAttr("denetle_json", "telefon", kod).toString())
            } catch (e: Exception) { JSONObject().put("hata", e.message ?: "bilinmeyen hata") }
            ana.post {
                val yeni = y.optJSONObject("yeni")
                when {
                    isFinishing || isDestroyed -> {}
                    yeni != null -> if (elle || !calisiyor) AlertDialog.Builder(this)
                        .setTitle("Yeni sürüm ${yeni.optString("surum")} hazır")
                        .setMessage(yeni.optString("notlar"))
                        .setPositiveButton("APK'yı indir") { _, _ ->
                            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(yeni.optString("adres")))) }
                        .setNegativeButton("Sonra", null).show()
                    elle -> uyar(if (y.has("hata")) "Denetlenemedi: ${y.optString("hata")}" else "Uygulama güncel.")
                }
            }
        }.start()
    }

    override fun onDestroy() {
        hepsiniDurdur()
        kameraSahibi.omur.currentState = Lifecycle.State.DESTROYED
        ana.removeCallbacksAndMessages(null)
        super.onDestroy()
    }

    override fun onStart() {
        super.onStart()
        gorunuyor = true
        kopru.callAttr("goruntu_iste", goruntu.visibility == View.VISIBLE)
    }

    override fun onPause() {
        ekranYonu()
        super.onPause()
    }

    override fun onStop() {
        gorunuyor = false
        kopru.callAttr("goruntu_iste", false)       // ekran kapali: kamera resmi cizilmesin
        super.onStop()
    }

    @Suppress("DEPRECATION")
    private fun ekranYonu(): Int {
        if (gorunuyor) sonYon = windowManager.defaultDisplay.rotation
        return sonYon
    }

    // ------------------------------------------------------------ ekran kapaliyken takip

    private fun servisAyarla(acik: Boolean) {
        servisAcik = acik
        val niyet = Intent(this, TakipServisi::class.java)
        try {
            if (acik) startService(niyet) else stopService(niyet)
        } catch (e: IllegalStateException) { servisAcik = false }    // uygulama arkadayken baslatilamaz
    }

    /** Oyun baslayinca (ilk hamle ya da Lichess gonderimi) ekran telefonun kendi suresinde kapanabilir. */
    private fun ekranKapanabilir(evet: Boolean) {
        if (evet) window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        else window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }

    /** Bazi telefonlar (Huawei) ekran kapaninca uygulamayi kapatir: pil izni bir kez istenir. */
    @android.annotation.SuppressLint("BatteryLife")
    private fun pilIzniSor() {
        if (ayarlar.getBoolean("pil_soruldu", false) ||
            getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(packageName)) return
        ayarlar.edit().putBoolean("pil_soruldu", true).apply()
        val huawei = Build.MANUFACTURER.lowercase() in listOf("huawei", "honor")
        AlertDialog.Builder(this).setTitle("Ekran kapalıyken çalışsın")
            .setMessage("Oyun başlayınca telefonun ekranı kapanabilir; hamle takibi ve yayın sürer. Telefonun " +
                "uygulamayı kapatmaması için açılacak soruda izin verin." +
                (if (huawei) "\n\nHuawei'de ayrıca: Ayarlar > Pil > Uygulama başlatma > Satranç Kamera. " +
                    "Otomatik yönetimi kapatın, çıkan üç seçeneği de açık bırakın." else ""))
            .setPositiveButton("İzin ver") { _, _ ->
                try {
                    startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                        Uri.parse("package:$packageName")))
                } catch (e: android.content.ActivityNotFoundException) {
                    uyar("Bu telefonda pil izni ekranı yok.")
                }
            }
            .setNegativeButton("Sonra", null).show()
    }

    // ------------------------------------------------------------ tanima

    private fun tanimaBaslat(argv: List<String>) {
        hepsiniDurdur()
        kopru.callAttr("baslat", filesDir.absolutePath, JSONArray(ayarArgv() + argv).toString())
        duraklatildi = false
        calisiyorYap(true)
        servisAyarla(true)
    }

    private fun hepsiniDurdur() {
        kameraBirak()
        kopru.callAttr("durdur")
        kopru.callAttr("yayin_durdur")
        servisAyarla(false)
    }

    private fun kameraBirak() {
        videoCalisiyor = false
        videoKaydiDurdur()
        videoYakala = null
        kameraSaglayici?.unbindAll()
        kamera = null
        kameraYurutucu?.shutdown()
        kameraYurutucu = null
        kameraSahibi.omur.currentState = Lifecycle.State.CREATED
    }

    private fun calisiyorYap(evet: Boolean) {
        calisiyor = evet
        baslaDugme.text = if (evet) "Durdur" else "Başlat"
    }

    // ------------------------------------------------------------ kamera (CameraX)

    private fun kameraBaslat() {
        tanimaBaslat(listOf("--kamera", "android"))
        mesaj.text = "Kamera açılıyor, tahta aranıyor..."
        pilIzniSor()
        val gelecek = ProcessCameraProvider.getInstance(this)
        gelecek.addListener({
            val saglayici = gelecek.get()
            kameraSaglayici = saglayici
            kameraYurutucu = Executors.newSingleThreadExecutor()
            kameraSahibi.omur.currentState = Lifecycle.State.RESUMED
            kameraBagla()
        }, ContextCompat.getMainExecutor(this))
    }

    /** Kamerayi tanimaya ve video kaydina baglar; cozunurluk degisince yeniden cagrilir. */
    private fun kameraBagla() {
        val saglayici = kameraSaglayici ?: return
        val yurutucu = kameraYurutucu ?: return
        val secici = ResolutionSelector.Builder()
            .setResolutionStrategy(
                ResolutionStrategy(
                    if (ayarlar.getString("cozunurluk", "dusuk") == "yuksek") Size(1280, 720)
                    else Size(640, 480),
                    ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER
                )
            ).build()
        val analiz = ImageAnalysis.Builder()
            .setResolutionSelector(secici)
            .setTargetRotation(ekranYonu())
            .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
            .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_RGBA_8888)
            .build()
        analiz.setAnalyzer(yurutucu) { kare ->
            try {
                // Python onceki kareyi islemediyse bu kareyi atla (hep en yenisi islenir)
                if (!kopru.callAttr("kare_bekliyor").toBoolean()) {
                    kopru.callAttr(
                        "kare_koy", rgbaBaytlari(kare), kare.width, kare.height, "rgba",
                        kare.imageInfo.rotationDegrees
                    )
                }
            } finally {
                kare.close()
            }
        }
        val k = videoylaBagla(saglayici, analiz) ?: run {
            videoYakala = null          // bu kamera ikisini birden desteklemiyor: yalniz tanima
            saglayici.unbindAll()
            saglayici.bindToLifecycle(kameraSahibi, CameraSelector.DEFAULT_BACK_CAMERA, analiz)
        }
        kamera = k
        k.cameraInfo.zoomState.observe(this) { z ->
            zoomDeger.text = String.format("%.1fx", z.zoomRatio)
        }
        k.cameraControl.setLinearZoom(zoomCubugu.progress / 100f)
    }

    /**
     * Mac videosu tanimayla birlikte baglanir: telefonun donanim kodlayicisi yazar, tanimayi yavaslatmaz.
     * Tanimanin gordugu alanin aynisi kaydedilsin diye once ayni en-boy orani denenir; her kamera her boyu
     * bu oranda vermez, o zaman en yakin boya, en son oran serbest birakilarak istenen boya gecilir.
     */
    private fun videoylaBagla(saglayici: ProcessCameraProvider, analiz: ImageAnalysis): Camera? {
        val oran = if (ayarlar.getString("cozunurluk", "dusuk") == "yuksek") AspectRatio.RATIO_16_9
                   else AspectRatio.RATIO_4_3
        val istenen = videoCozunurlugu()
        val sira = when (istenen) {
            "480" -> listOf("480", "720", "1080")
            "1080" -> listOf("1080", "720", "480")
            else -> listOf("720", "480", "1080")
        }
        val kaliteler = mapOf("480" to Quality.SD, "720" to Quality.HD, "1080" to Quality.FHD)
        val verilen = Recorder.getVideoCapabilities(saglayici.getCameraInfo(CameraSelector.DEFAULT_BACK_CAMERA))
            .getSupportedQualities(DynamicRange.SDR)
        val boylar = sira.filter { kaliteler[it] in verilen }
        for ((boy, denenenOran) in boylar.map { it to oran } + boylar.map { it to AspectRatio.RATIO_DEFAULT }) {
            val yakala = VideoCapture.withOutput(Recorder.Builder()
                .setQualitySelector(QualitySelector.from(kaliteler.getValue(boy)))
                .setAspectRatio(denenenOran)
                .setTargetVideoEncodingBitRate(when (boy) { "480" -> 1_000_000; "1080" -> 4_500_000; else -> 2_200_000 })
                .build())
            saglayici.unbindAll()
            try {
                val k = saglayici.bindToLifecycle(kameraSahibi, CameraSelector.DEFAULT_BACK_CAMERA, analiz, yakala)
                videoYakala = yakala
                videoGercekBoy = boy
                return k
            } catch (e: IllegalArgumentException) { /* bu boy ve oran yok: siradaki */ }
        }
        return null
    }

    // ------------------------------------------------------------ yakinlastirma (zoom)

    private fun zoomKur() {
        zoomCubugu = findViewById(R.id.zoom_cubugu)
        zoomDeger = findViewById(R.id.zoom_deger)
        zoomCubugu.progress = ayarlar.getInt("zoom", 0)
        zoomCubugu.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(cubuk: SeekBar, deger: Int, kullanici: Boolean) {
                kamera?.cameraControl?.setLinearZoom(deger / 100f)
                ayarlar.edit().putInt("zoom", deger).apply()
            }
            override fun onStartTrackingTouch(cubuk: SeekBar) {}
            override fun onStopTrackingTouch(cubuk: SeekBar) { zoomDegisti() }
        })
        // Kamera ekraninda iki parmakla yakinlastirma
        val sikistirma = ScaleGestureDetector(this,
            object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
                override fun onScale(algilayici: ScaleGestureDetector): Boolean {
                    val oran = (algilayici.scaleFactor - 1f) * 100f
                    zoomCubugu.progress = (zoomCubugu.progress + oran.toInt()).coerceIn(0, 100)
                    return true
                }
                override fun onScaleEnd(algilayici: ScaleGestureDetector) { zoomDegisti() }
            })
        goruntu.setOnTouchListener { v, olay ->
            sikistirma.onTouchEvent(olay)
            if (olay.action == MotionEvent.ACTION_UP) v.performClick()
            true
        }
    }

    /** Yakinlastirma degisince tahtanin yeri degisir: Python tarafi baslamadan once kendisi yeniden arar. */
    private fun zoomDegisti() {
        if (calisiyor && kamera != null) {
            mesaj.text = "Yakınlaştırma değişti. Tahta yeniden aranıyor. Oyun başladıktan sonra " +
                "değiştirirseniz taşlar başlangıçtayken Tahtayı bul'a basın."
        }
    }

    private fun rgbaBaytlari(kare: ImageProxy): ByteArray {
        val duzlem = kare.planes[0]
        val tampon: ByteBuffer = duzlem.buffer
        val satir = kare.width * 4
        val cikti = ByteArray(satir * kare.height)
        if (duzlem.rowStride == satir) {
            tampon.rewind()
            tampon.get(cikti)
        } else {
            for (y in 0 until kare.height) {
                tampon.position(y * duzlem.rowStride)
                tampon.get(cikti, y * satir, satir)
            }
        }
        return cikti
    }

    // ------------------------------------------------------------ mac videosu

    private fun videoCozunurlugu() = ayarlar.getString("video_cozunurluk", "720")!!

    private fun videoHatasi(metin: String) {
        kayitHata = metin
        kayitHataZamani = System.currentTimeMillis()
        uyar(metin)
    }

    private fun videoKaydiBaslat() {
        if (kayitIstendi) return
        if (!calisiyor || kamera == null) { videoHatasi("Video kaydı için önce Başlat'a basın."); return }
        if (videoYakala == null) { videoHatasi("Bu telefon hamle takibi sürerken video kaydedemiyor."); return }
        if (videoKlasoru.usableSpace < 500_000_000L) {
            videoHatasi("Telefonda yer az (500 MB'den az). Videolar'dan eski kayıtları silin."); return
        }
        kayitHata = null
        kayitOncekiMs = 0L
        kayitIstendi = true
        if (videoGercekBoy != videoCozunurlugu())
            uyar("Bu telefonun kamerası ${videoCozunurlugu()}p veremiyor, ${videoGercekBoy}p kaydediliyor.")
        if (kayit == null) videoParcasiBaslat()   // onceki dosya henuz kapaniyorsa videoOlayi baslatir
    }

    private fun videoKaydiDurdur() {
        kayitIstendi = false
        kayit?.stop()       // dosya videoOlayi(Finalize) icinde asil adini alir
    }

    private fun videoDevamEt() {
        if (kayitIstendi && kayit == null && calisiyor && videoYakala != null && !isDestroyed) videoParcasiBaslat()
    }

    /** Kayit 30 dakikalik parcalar halinde yazilir: telefon kapanirsa en cok son parca kaybolur. */
    private fun videoParcasiBaslat() {
        val yakala = videoYakala ?: return
        val ad = kopru.callAttr("video_adi", ayarlar.getString("masa", ""), ayarlar.getString("beyaz_adi", ""),
            ayarlar.getString("siyah_adi", "")).toString()
        val gecici = File(videoKlasoru, ad.removeSuffix(".mp4") + ".yarim.mp4")
        kayitMs = 0L
        kayitBoyut = 0L
        try {
            yakala.targetRotation = ekranYonu()
            kayit = yakala.output
                .prepareRecording(this, FileOutputOptions.Builder(gecici).setDurationLimitMillis(30 * 60_000L).build())
                .start(ContextCompat.getMainExecutor(this)) { videoOlayi(it, gecici) }
        } catch (e: Exception) {
            kayit = null
            kayitIstendi = false
            videoHatasi("Video kaydı başlatılamadı: ${e.message}")
        }
    }

    private fun videoOlayi(olay: VideoRecordEvent, gecici: File) {
        kayitMs = olay.recordingStats.recordedDurationNanos / 1_000_000
        kayitBoyut = olay.recordingStats.numBytesRecorded
        if (olay !is VideoRecordEvent.Finalize) return
        kayit = null
        val sure = kayitMs
        kayitOncekiMs += sure
        kayitMs = 0L
        val saklandi = videoyuTamamla(gecici)
        if (!kayitIstendi) {
            if (!isDestroyed) uyar(if (saklandi) "Video kaydedildi. Videolar'dan izleyebilirsiniz."
                                   else "Video kaydedilemedi (hata ${olay.error}).")
            return
        }
        // Kullanici durdurmadi: parca doldu ya da hata oldu
        if (olay.error == VideoRecordEvent.Finalize.ERROR_INSUFFICIENT_STORAGE) {
            kayitIstendi = false
            videoHatasi("Telefonda yer kalmadı, video kaydı durdu. O ana kadarki video saklandı.")
        } else if (sure < 2000 && olay.error != VideoRecordEvent.Finalize.ERROR_DURATION_LIMIT_REACHED &&
            olay.error != VideoRecordEvent.Finalize.ERROR_NONE) {
            kayitIstendi = false        // hemen kapanan kaydi durmadan yeniden deneme
            videoHatasi("Video kaydı durdu (hata ${olay.error}). Yeniden başlatın.")
        } else videoDevamEt()
    }

    /** Biten dosya acilabiliyorsa asil adini alir ve listede gorunur. */
    private fun videoyuTamamla(gecici: File): Boolean {
        val okuyucu = MediaMetadataRetriever()
        val sure = try {
            okuyucu.setDataSource(gecici.absolutePath)
            okuyucu.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
        } catch (e: Exception) { 0L } finally { okuyucu.release() }
        if (sure <= 0L) { if (gecici.length() == 0L) gecici.delete(); return false }
        return gecici.renameTo(File(gecici.parentFile, gecici.name.replace(".yarim.mp4", ".mp4")))
    }

    /** Uygulama kapanirken adi degismemis saglam videolar listeye alinir. */
    private fun yarimKalanlariKurtar() {
        val yarimlar = videoKlasoru.listFiles { f -> f.name.endsWith(".yarim.mp4") } ?: return
        val acilmayan = yarimlar.count { !videoyuTamamla(it) && it.exists() }
        if (acilmayan > 0) uyar("Telefon ya da uygulama kapandığı için $acilmayan video yarım kaldı (Videolar'da silebilirsiniz).")
    }

    /** Dugmeyi ve bilgisayardaki sayfalarin gordugu durumu gunceller; bilgisayardan gelen istegi uygular. */
    private fun videoyuGuncelle() {
        kopru.callAttr("video_istegi")?.toBoolean()?.let { if (it) videoKaydiBaslat() else videoKaydiDurdur() }
        val simdi = System.currentTimeMillis()
        if (simdi - kayitBildirim < 700) return
        kayitBildirim = simdi
        val bos = videoKlasoru.usableSpace
        if (kayit != null && bos < 200_000_000L) {
            videoKaydiDurdur()
            videoHatasi("Telefonda yer kalmadı, video kaydı durdu. O ana kadarki video saklandı.")
        }
        if (kayitHata != null && simdi - kayitHataZamani > 120_000) kayitHata = null
        val sn = (kayitOncekiMs + kayitMs) / 1000
        videoDugme.text = if (kayitIstendi) "■ Kaydı durdur  ${sureMetni(sn)}" else "● Video kaydını başlat"
        videoDugme.setTextColor(if (kayitIstendi) 0xFFFF5252.toInt() else baslaDugme.currentTextColor)
        kopru.callAttr("video_durumu", JSONObject().put("acik", kayitIstendi).put("sure", sn)
            .put("boyut", kayitBoyut).put("hata", kayitHata ?: JSONObject.NULL).put("bos", bos)
            .put("cozunurluk", videoCozunurlugu()).toString())
    }

    private fun sureMetni(sn: Long) = if (sn >= 3600) String.format("%d:%02d:%02d", sn / 3600, sn % 3600 / 60, sn % 60)
                                      else String.format("%02d:%02d", sn / 60, sn % 60)

    private fun videolariGoster() {
        val liste = JSONArray(kopru.callAttr("video_listesi").toString())
        val adlar = mutableListOf<String>()
        val isler = mutableListOf<() -> Unit>()
        for (i in 0 until liste.length()) {
            val v = liste.getJSONObject(i)
            adlar += "▶ ${v.optString("gorunen")}\n${boyutMetni(v.optLong("boyut"))}"
            isler += { videoIzle(File(videoKlasoru, v.optString("ad")), v.optString("gorunen")) }
        }
        if (kayit == null) videoKlasoru.listFiles { f -> f.name.endsWith(".yarim.mp4") }?.forEach { f ->
            adlar += "Yarım kalmış, açılmıyor: ${f.name.removeSuffix(".yarim.mp4")}\n${boyutMetni(f.length())}"
            isler += { videoSil(f, "Yarım kalmış kayıt") }
        }
        if (adlar.isEmpty()) {
            uyar(if (kayitIstendi) "Kayıt sürüyor. Durdurunca video burada görünür." else "Henüz video yok."); return
        }
        AlertDialog.Builder(this).setTitle("Videolar")
            .setItems(adlar.toTypedArray()) { _, i -> isler[i]() }
            .setNegativeButton("Kapat", null).show()
    }

    private fun boyutMetni(b: Long) = if (b >= 1_000_000_000L) String.format("%.1f GB", b / 1e9)
                                      else "${maxOf(1L, b / 1_000_000L)} MB"

    private fun videoSil(dosya: File, ad: String, silinince: () -> Unit = {}) {
        AlertDialog.Builder(this).setMessage("$ad silinsin mi? Geri alınamaz.")
            .setPositiveButton("Sil") { _, _ -> dosya.delete(); silinince(); uyar("Silindi.") }
            .setNegativeButton("Vazgeç", null).show()
    }

    /** Video uygulamanin icinde oynar: baska uygulamaya gecilmedigi icin hamle takibi ve kayit durmaz. */
    private fun videoIzle(dosya: File, ad: String) {
        val pencere = Dialog(this, android.R.style.Theme_Black_NoTitleBar_Fullscreen)
        val oynatici = VideoView(this)
        val ust = LinearLayout(this).apply { gravity = Gravity.CENTER_VERTICAL }
        ust.addView(TextView(this).apply { text = ad; setTextColor(0xFFE0E0E0.toInt()); setPadding(16, 0, 16, 0) },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        fun dugme(yazi: String, is_: () -> Unit) =
            ust.addView(Button(this).apply { text = yazi; setOnClickListener { is_() } })
        dugme("Paylaş") { dosyaPaylas(dosya, "video/mp4", "Videoyu paylaş") }
        dugme("Sil") { videoSil(dosya, ad) { pencere.dismiss() } }
        dugme("Kapat") { pencere.dismiss() }
        val kutu = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER_HORIZONTAL }
        kutu.addView(ust, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))
        val orta = FrameLayout(this)        // kucuk video da ekrani doldurur, en-boy orani korunur
        orta.addView(oynatici, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT, Gravity.CENTER))
        kutu.addView(orta, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f))
        pencere.setContentView(kutu)
        val kumanda = MediaController(this)
        kumanda.setAnchorView(orta)
        oynatici.setMediaController(kumanda)
        oynatici.setOnPreparedListener { oynatici.start(); kumanda.show(3000) }
        oynatici.setOnErrorListener { _, _, _ -> pencere.dismiss(); uyar("Video açılamadı."); true }
        oynatici.setVideoPath(dosya.absolutePath)
        pencere.setOnDismissListener { oynatici.stopPlayback() }
        pencere.show()
    }

    // ------------------------------------------------------------ test videosu

    private fun videoBaslat(uri: Uri) {
        val ad = dosyaAdi(uri)
        val argv = mutableListOf("--kamera", "android", "--hemen")
        // Programin kendi tahta kaydi zaten duzlestirilmistir (Windows'taki gibi)
        if (ad.startsWith("tahta_kaydi")) argv.add("--duz")
        tanimaBaslat(argv)
        videoCalisiyor = true
        Thread {
            val okuyucu = MediaMetadataRetriever()
            try {
                okuyucu.setDataSource(this, uri)
                if (Build.VERSION.SDK_INT >= 28) kareKareOku(okuyucu) else zamanlaOku(okuyucu)
                while (videoCalisiyor && kopru.callAttr("kare_bekliyor").toBoolean()) Thread.sleep(10)
                Thread.sleep(1500)   // son karenin islenmesine zaman tani
            } catch (e: Exception) {
                ana.post { uyar("Video okunamadı: ${e.message}") }
            } finally {
                okuyucu.release()
                if (videoCalisiyor) kopru.callAttr("durdur")
                videoCalisiyor = false
                videoIlerleme = ""
            }
        }.start()
    }

    @RequiresApi(28)
    private fun kareKareOku(okuyucu: MediaMetadataRetriever) {
        val toplam = okuyucu.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_FRAME_COUNT)
            ?.toIntOrNull() ?: 0
        var i = 0
        while (videoCalisiyor && i < toplam) {
            val adet = minOf(10, toplam - i)
            for (bmp in okuyucu.getFramesAtIndex(i, adet)) {
                if (!videoCalisiyor) break
                kareVer(bmp)
            }
            i += adet
            videoIlerleme = "Video: kare $i / $toplam"
        }
    }

    private fun zamanlaOku(okuyucu: MediaMetadataRetriever) {
        val sureMs = okuyucu.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)
            ?.toLongOrNull() ?: 0L
        var t = 0L
        while (videoCalisiyor && t < sureMs) {
            okuyucu.getFrameAtTime(t * 1000, MediaMetadataRetriever.OPTION_CLOSEST)?.let { kareVer(it) }
            t += 66   // ~15 kare/sn
            videoIlerleme = "Video: ${t / 1000} / ${sureMs / 1000} sn"
        }
    }

    private fun kareVer(kaynak: Bitmap) {
        val bmp = if (kaynak.config == Bitmap.Config.ARGB_8888) kaynak
        else kaynak.copy(Bitmap.Config.ARGB_8888, false)
        // video modunda hic kare atlanmaz: Python bir kareyi bitirmeden yenisi verilmez
        while (videoCalisiyor && kopru.callAttr("kare_bekliyor").toBoolean()) Thread.sleep(2)
        val baytlar = ByteArray(bmp.byteCount)
        bmp.copyPixelsToBuffer(ByteBuffer.wrap(baytlar))   // ARGB_8888 bellekte R,G,B,A sirasindadir
        kopru.callAttr("kare_koy", baytlar, bmp.width, bmp.height, "rgba", 0)
        if (bmp !== kaynak) bmp.recycle()
        kaynak.recycle()
    }

    private fun dosyaAdi(uri: Uri): String {
        contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
            if (c.moveToFirst()) return c.getString(0) ?: ""
        }
        return uri.lastPathSegment ?: ""
    }

    // ------------------------------------------------------------ ekran

    private val ekraniGuncelle = object : Runnable {
        override fun run() {
            try {
                if (gorunuyor && goruntu.visibility == View.VISIBLE) {
                    kopru.callAttr("goruntu_yeni")?.toJava(ByteArray::class.java)?.let { jpeg ->
                        BitmapFactory.decodeByteArray(jpeg, 0, jpeg.size)?.let { goruntu.setImageBitmap(it) }
                    }
                }
                val uzakAyar = kopru.callAttr("uzak_ayar_al")?.toString()
                if (uzakAyar != null) uzakAyarUygula(JSONObject(uzakAyar))
                else videoyuGuncelle()      // once ayar (or. cozunurluk) uygulanir, sonra kayit istegi
                if (gorunuyor) {            // ekran kapaliyken cizim yok, takip Python'da surer
                    val d = JSONObject(kopru.callAttr("durum_json").toString())
                    if (d.has("mesaj")) durumuGoster(d)
                    d.optString("saat").let { if (it.startsWith("Saat:")) mesaj.append("\n$it") }
                    if (videoIlerleme.isNotEmpty()) mesaj.append("\n$videoIlerleme")
                    ekranKapanabilir(calisiyor && ((d.optJSONArray("hamle_satirlari")?.length() ?: 0) > 0 ||
                        d.optJSONObject("yayin")?.optBoolean("calisiyor") == true))
                }
                if (calisiyor && !kopru.callAttr("calisiyor").toBoolean()) {
                    calisiyorYap(false)
                    kameraBirak()
                    val hata = kopru.callAttr("hata")
                    if (hata != null) mesaj.text = "Hata:\n$hata" else mesaj.append("\nDurdu. PGN hazır (Diğer > PGN paylaş).")
                }
                // Takip kendiliginden bittiyse bekleyen (gecikmeli) Lichess gonderimi bitene kadar uyumaz
                if (servisAcik && !calisiyor &&
                    !JSONObject(kopru.callAttr("yayin_durum_json").toString()).optBoolean("calisiyor")) servisAyarla(false)
            } catch (e: Exception) {
                mesaj.text = "Ekran hatası: ${e.message}"
            }
            ana.postDelayed(this, if (gorunuyor) 150 else 500)
        }
    }

    /** Kamera terfi tasinin turunu goremez, vezir yazilir: hemen sorulur. Oyun ilerlerse soru kapanir. */
    private fun terfiSor(t: JSONObject?) {
        val iz = if (t != null && t.optString("tas") == "q" && t.optInt("sonra") < 4)
            "${t.optInt("no")}${t.optString("kare")}" else ""
        if (iz == terfiSorulan) return
        terfiSorusu?.dismiss()
        terfiSorusu = null
        terfiSorulan = iz
        if (iz.isEmpty() || isFinishing) return
        terfiSorusu = AlertDialog.Builder(this)
            .setTitle("${t!!.optString("kare")} terfisi: tahtadaki taş hangisi?")
            .setItems(arrayOf("Vezir", "Kale", "Fil", "At")) { _, secim ->
                if (secim > 0) kopru.callAttr("komut", "tus", listOf("v", "k", "f", "a")[secim])
            }
            .show()
    }

    private fun durumuGoster(d: JSONObject) {
        terfiSor(d.optJSONObject("terfi"))
        val u = d.optJSONArray("uyari")
        if (u != null && u.length() >= 2) {
            val satirlar = u.optJSONArray(1)
            uyari.text = "${u.optString(0)}: ${satirlar?.optString(0) ?: u.optString(1)}"
            uyari.visibility = View.VISIBLE
        } else uyari.visibility = View.GONE
        val y = d.optJSONObject("yayin")
        mesaj.text = d.optString("mesaj") +
            (if (y != null && y.optString("mesaj").isNotEmpty()) "\nLichess: ${y.optString("mesaj")}" else "")
        duraklatildi = d.optBoolean("duraklat", false)

        val satirlar = d.optJSONArray("hamle_satirlari")
        val metin = if (satirlar != null) (0 until satirlar.length()).joinToString("\n") { satirlar.optString(it) } else ""
        if (metin != sonHamleMetni) {
            sonHamleMetni = metin
            hamleler.text = metin
            hamleKaydirma.post { hamleKaydirma.fullScroll(View.FOCUS_DOWN) }
        }

        if (!d.isNull("fen_simdi")) dijital.fen = d.optString("fen_simdi")
        val son = d.optJSONArray("son_hamle")
        dijital.sonHamle = if (son != null && son.length() == 2) Pair(son.optInt(0), son.optInt(1)) else null
        dijital.sahKare = if (d.isNull("sah_kare")) null else d.optInt("sah_kare")
        dijital.beyazAdi = d.optString("beyaz_adi", dijital.beyazAdi)
        dijital.siyahAdi = d.optString("siyah_adi", dijital.siyahAdi)
        dijital.beyazSaat = if (d.isNull("saat_beyaz")) null else d.optString("saat_beyaz")
        dijital.siyahSaat = if (d.isNull("saat_siyah")) null else d.optString("saat_siyah")
        dijital.akanSaat = if (d.isNull("saat_akan")) null else d.optString("saat_akan")
        dijital.siraBeyazda = d.optString("sira", "Beyaz") == "Beyaz"
        sanalSaat = d.optString("saat_modu") == "sanal"
        sanalDurdu = d.optBoolean("saat_durdu", false)
        val uy = d.optJSONArray("uyumsuz")
        dijital.uyumsuz = if (uy != null) (0 until uy.length()).map { uy.optInt(it) }.toSet() else emptySet()
        dijital.guncelle()
    }

    // ------------------------------------------------------------ Diger menusu

    private var sanalSaat = false
    private var sanalDurdu = false

    private fun digerMenusu(dugme: View) {
        val menu = PopupMenu(this, dugme)
        val m = menu.menu
        m.add(0, 2, 1, "Elle hamle ekle")
        val terfi = m.addSubMenu(0, 3, 2, "Son terfi taşı")
        terfi.add(0, 31, 0, "Vezir"); terfi.add(0, 32, 1, "Kale"); terfi.add(0, 33, 2, "Fil"); terfi.add(0, 34, 3, "At")
        m.add(0, 4, 3, if (duraklatildi) "Devam et" else "Duraklat")
        m.add(0, 5, 4, "Kamera yanlış görüyor: kırmızıları öğren")
        m.add(0, 6, 5, "Yeni oyun")
        m.add(0, 7, 6, "Konum gir (FEN)")
        m.add(0, 8, 7, "PGN paylaş")
        m.add(0, 9, 8, "Sorun bildir (günlük + kamera görüntüsü)")
        m.add(0, 10, 9, "Bilgisayardan yönet")
        m.add(0, 11, 10, "Lichess'e gönder")
        m.add(0, 12, 11, "Sonuç gir (1-0, 0-1, ½-½)")
        m.add(0, 13, 12, "Kayıtlı oyunlar (arşiv)")
        m.add(0, 14, 13, "Güncelleme denetle")
        if (calisiyor && sanalSaat) {
            m.add(0, 41, 14, if (sanalDurdu) "Sanal saati başlat" else "Sanal saati durdur")
            m.add(0, 42, 15, "Sanal saati düzelt")
        }
        menu.setOnMenuItemClickListener { item ->
            val calisiyorMu = calisiyor
            val gerekli = item.itemId !in listOf(1, 3, 8, 9, 10, 11, 14)
            if (gerekli && !calisiyorMu) { uyar("Önce Başlat'a basın."); return@setOnMenuItemClickListener true }
            when (item.itemId) {
                2 -> metinSor("Elle hamle", "İngilizce harfler: N at, B fil, R kale, Q vezir, K şah (ör. Nf3, exd5, O-O)", "") {
                    if (it.isNotBlank()) kopru.callAttr("komut", "hamle", it.trim())
                }
                31 -> kopru.callAttr("komut", "tus", "v")
                32 -> kopru.callAttr("komut", "tus", "k")
                33 -> kopru.callAttr("komut", "tus", "f")
                34 -> kopru.callAttr("komut", "tus", "a")
                41 -> kopru.callAttr("komut", "saat", JSONObject().put("durdu", !sanalDurdu).toString())
                42 -> sanalSaatDuzelt()
                4 -> kopru.callAttr("komut", "duraklat", !duraklatildi)
                5 -> kopru.callAttr("komut", "kare", null)
                6 -> AlertDialog.Builder(this).setMessage("Yeni oyun başlasın mı? Bu oyun ayrı dosyaya saklanır.")
                    .setPositiveButton("Başlat") { _, _ -> kopru.callAttr("yeni_oyun") }
                    .setNegativeButton("Vazgeç", null).show()
                7 -> metinSor("Konum (FEN)", "Lichess tahta düzenleyicisinden kopyalanan FEN", "") { fen ->
                    if (fen.isNotBlank()) {
                        val sira = if (fen.trim().split(" ").getOrNull(1) == "b") "siyah" else "beyaz"
                        kopru.callAttr("konum_gir", fen.trim(), sira)
                    }
                }
                8 -> pgnPaylas()
                9 -> taniPaylas()
                10 -> uzakGoster()
                11 -> yayinGoster()
                12 -> sonucGir()
                13 -> arsivGoster()
                14 -> guncellemeDenetle(elle = true)
            }
            true
        }
        menu.show()
    }

    private fun metinSor(baslik: String, aciklama: String, ilk: String, sonuc: (String) -> Unit) {
        val giris = EditText(this).apply {
            setText(ilk); inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
        }
        AlertDialog.Builder(this).setTitle(baslik).setMessage(aciklama).setView(giris)
            .setPositiveButton("Tamam") { _, _ -> sonuc(giris.text.toString()) }
            .setNegativeButton("Vazgeç", null).show()
    }

    // ------------------------------------------------------------ ayarlar

    private val ayarlar by lazy { getSharedPreferences("ayarlar", MODE_PRIVATE) }

    private val turnuvaAlanlari = listOf("etkinlik", "tur", "masa", "yer")

    private fun turnuvaJson(): String {
        val j = JSONObject()
        for (k in turnuvaAlanlari) j.put(k, ayarlar.getString(k, "")!!.trim())
        return j.toString()
    }

    private fun ayarArgv(): List<String> {
        val a = ayarlar
        val argv = mutableListOf(
            "--pgn", "oyun.pgn",
            "--beyaz", a.getString("beyaz", "oto")!!,
            "--beyaz-adi", a.getString("beyaz_adi", "Beyaz")!!.ifBlank { "Beyaz" },
            "--siyah-adi", a.getString("siyah_adi", "Siyah")!!.ifBlank { "Siyah" }
        )
        for (k in turnuvaAlanlari) argv += listOf("--$k", a.getString(k, "")!!.trim())
        when (a.getString("baslangic", "yeni")) {
            "devam" -> if (File(filesDir, "oyun.pgn").exists()) argv += listOf("--devam", "oyun.pgn")
            "fen" -> a.getString("fen", "")!!.trim().let {
                if (it.isNotEmpty()) argv += listOf("--fen", it, "--sira", a.getString("sira", "beyaz")!!)
            }
        }
        if (a.getBoolean("hemen", false)) argv += "--hemen"
        argv += listOf("--saat", a.getString("saat_modu", "oto")!!, "--sure", a.getString("saat_sure", "10")!!,
                       "--ekleme", (a.getString("saat_ekleme", "0")!!.toIntOrNull() ?: 0).toString())
        return argv
    }

    private val saatAlanlari = listOf("saat_modu", "saat_sure", "saat_ekleme")

    /** Saat ayarlari oyun sirasinda da gecerlidir (sure degisikligi isleyen saati bozmaz, sonraki oyunda gecer). */
    private fun saatAyariniGonder() {
        kopru.callAttr("komut", "saat", JSONObject()
            .put("mod", ayarlar.getString("saat_modu", "oto"))
            .put("sure", ayarlar.getString("saat_sure", "10"))
            .put("ekleme", ayarlar.getString("saat_ekleme", "0")!!.toIntOrNull() ?: 0).toString())
    }

    /** Sanal saatin iki suresini elle duzelt (gercek saatle arasi acildiysa). */
    private fun sanalSaatDuzelt() {
        val sureler = Regex("[0-9]+(:[0-5]?[0-9]){0,2}")
        metinSor("Beyazın süresi", "dk:sn ya da sa:dk:sn", dijital.beyazSaat ?: "") { b ->
            metinSor("Siyahın süresi", "dk:sn ya da sa:dk:sn", dijital.siyahSaat ?: "") { s ->
                if (sureler.matches(b.trim()) && sureler.matches(s.trim()))
                    kopru.callAttr("komut", "saat", JSONObject().put("beyaz", b.trim()).put("siyah", s.trim()).toString())
                else uyar("Süre 4:30 ya da 1:30:00 gibi olmalı.")
            }
        }
    }

    /** Telefondaki ayarlari bilgisayardaki sayfaya bildirir (jeton sayfaya gonderilmez, Python maskeler). */
    private fun ayarlariBildir() {
        val j = JSONObject()
        for (k in listOf("beyaz_adi", "siyah_adi", "beyaz", "baslangic", "fen", "cozunurluk", "video_cozunurluk",
                         "etkinlik", "tur", "masa", "yer",
                         "lichess_jeton", "lichess_gorunurluk")) {
            ayarlar.getString(k, null)?.let { j.put(k, it) }
        }
        j.put("saat_modu", ayarlar.getString("saat_modu", "oto"))
        j.put("saat_sure", ayarlar.getString("saat_sure", "10"))
        j.put("saat_ekleme", ayarlar.getString("saat_ekleme", "0"))
        j.put("hemen", ayarlar.getBoolean("hemen", false))
        kopru.callAttr("ayarlari_bildir", j.toString())
    }

    /** Bilgisayardaki sayfadan gelen ayarlar: kaydedilir; adlar ve Lichess hemen gecerli olur. */
    private fun uzakAyarUygula(j: JSONObject) {
        val eskiVideo = videoCozunurlugu()
        val e = ayarlar.edit()
        for (k in j.keys()) {
            when (val v = j.get(k)) {
                is Boolean -> e.putBoolean(k, v)
                else -> e.putString(k, v.toString())
            }
        }
        if (j.has("fen")) {
            e.putString("sira", if (j.optString("fen").split(" ").getOrNull(1) == "b") "siyah" else "beyaz")
        }
        e.apply()
        videoCozunurluguDegisti(eskiVideo)
        oyuncuAdlariniGoster()
        if (calisiyor) {
            if (saatAlanlari.any { j.has(it) }) saatAyariniGonder()
            if (turnuvaAlanlari.any { j.has(it) }) kopru.callAttr("komut", "turnuva", turnuvaJson())
            if (j.has("beyaz_adi") || j.has("siyah_adi")) {
                kopru.callAttr("komut", "adlar", JSONArray(listOf(
                    ayarlar.getString("beyaz_adi", "Beyaz"), ayarlar.getString("siyah_adi", "Siyah"))).toString())
            }
        }
        ayarlariBildir()
        uyar("Ayarlar bilgisayardan değiştirildi.")
    }

    /** Kayit surmuyorsa hemen, suruyorsa sonraki kayitta gecerli olur. */
    private fun videoCozunurluguDegisti(eski: String) {
        if (videoCozunurlugu() != eski && !kayitIstendi && kayit == null && calisiyor && kamera != null) kameraBagla()
    }

    private fun oyuncuAdlariniGoster() {
        dijital.beyazAdi = ayarlar.getString("beyaz_adi", "Beyaz")!!.ifBlank { "Beyaz" }
        dijital.siyahAdi = ayarlar.getString("siyah_adi", "Siyah")!!.ifBlank { "Siyah" }
        dijital.guncelle()
    }

    private fun ayarlariAc() {
        val p = (16 * resources.displayMetrics.density).toInt()
        val kutu = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(p, p / 2, p, 0) }
        fun etiket(t: String) = TextView(this).apply { text = t; setPadding(0, p / 2, 0, 0) }
        val beyazAdi = EditText(this).apply { setText(ayarlar.getString("beyaz_adi", "Beyaz")) }
        val siyahAdi = EditText(this).apply { setText(ayarlar.getString("siyah_adi", "Siyah")) }
        val yonler = listOf("oto", "alt", "ust", "sol", "sag")
        val yonAdlari = listOf("Otomatik bul", "Altta", "Üstte", "Solda", "Sağda")
        val yon = Spinner(this).apply {
            adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item, yonAdlari)
            setSelection(yonler.indexOf(ayarlar.getString("beyaz", "oto")).coerceAtLeast(0))
        }
        val baslangic = RadioGroup(this)
        val yeni = RadioButton(this).apply { text = "Yeni oyun (başlangıç dizilişi)"; id = View.generateViewId() }
        val devam = RadioButton(this).apply { text = "Önceki oyuna devam"; id = View.generateViewId() }
        val fenSec = RadioButton(this).apply { text = "Bu konumdan (FEN):"; id = View.generateViewId() }
        baslangic.addView(yeni); baslangic.addView(devam); baslangic.addView(fenSec)
        baslangic.check(when (ayarlar.getString("baslangic", "yeni")) { "devam" -> devam.id; "fen" -> fenSec.id; else -> yeni.id })
        val fen = EditText(this).apply { setText(ayarlar.getString("fen", "")); hint = "FEN" }
        val hemen = CheckBox(this).apply {
            text = "Tahta durunca kendisi öğrensin (Tahtayı bul'a basmadan)"
            isChecked = ayarlar.getBoolean("hemen", false)
        }
        val turnuvaKutulari = turnuvaAlanlari.associateWith { k ->
            EditText(this).apply {
                setText(ayarlar.getString(k, ""))
                hint = mapOf("etkinlik" to "ör. Okul Turnuvası 2026", "tur" to "ör. 3",
                             "masa" to "ör. 1", "yer" to "ör. İstanbul")[k]
                if (k == "tur" || k == "masa") inputType = InputType.TYPE_CLASS_NUMBER
            }
        }
        kutu.addView(etiket("Etkinlik")); kutu.addView(turnuvaKutulari["etkinlik"])
        kutu.addView(etiket("Tur")); kutu.addView(turnuvaKutulari["tur"])
        kutu.addView(etiket("Masa no")); kutu.addView(turnuvaKutulari["masa"])
        kutu.addView(etiket("Yer")); kutu.addView(turnuvaKutulari["yer"])
        kutu.addView(etiket("Beyaz oyuncu")); kutu.addView(beyazAdi)
        kutu.addView(etiket("Siyah oyuncu")); kutu.addView(siyahAdi)
        kutu.addView(etiket("Beyaz taşlar ekranda")); kutu.addView(yon)
        kutu.addView(etiket("Başlangıç konumu")); kutu.addView(baslangic); kutu.addView(fen)
        kutu.addView(hemen)
        val yuksek = CheckBox(this).apply {
            text = "Yüksek kamera çözünürlüğü (1280x720, daha yavaş). Kapalıyken 640x480, hızlı."
            isChecked = ayarlar.getString("cozunurluk", "dusuk") == "yuksek"
        }
        kutu.addView(yuksek)
        val videoSecenekleri = listOf("480", "720", "1080")
        val videoCoz = Spinner(this).apply {
            adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item,
                listOf("480p (saatte yaklaşık 0,5 GB)", "720p (saatte yaklaşık 1 GB)", "1080p (saatte yaklaşık 2 GB)"))
            setSelection(videoSecenekleri.indexOf(videoCozunurlugu()).coerceAtLeast(0))
        }
        kutu.addView(etiket("Video kaydı çözünürlüğü")); kutu.addView(videoCoz)
        // Saat: kameradan ya da sanal
        val saatModlari = listOf("oto", "sanal", "yok")
        val saatModu = Spinner(this).apply {
            adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item,
                listOf("Satranç saatini kameradan oku", "Sanal saat (hamle yapıldıkça işler)", "Saat yok"))
            setSelection(saatModlari.indexOf(ayarlar.getString("saat_modu", "oto")).coerceAtLeast(0))
        }
        val saatSure = EditText(this).apply { setText(ayarlar.getString("saat_sure", "10")) }
        val saatEkleme = EditText(this).apply {
            setText(ayarlar.getString("saat_ekleme", "0")); inputType = InputType.TYPE_CLASS_NUMBER
        }
        kutu.addView(etiket("Saat")); kutu.addView(saatModu)
        kutu.addView(etiket("Sanal saat: süre (10 = dakika, ya da 1:30:00)")); kutu.addView(saatSure)
        kutu.addView(etiket("Sanal saat: hamle başına ekleme (saniye)")); kutu.addView(saatEkleme)
        // Lichess
        val jeton = EditText(this).apply {
            setText(ayarlar.getString("lichess_jeton", "")); hint = "lip_... jetonu"
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
        }
        val jetonAl = Button(this).apply {
            text = "Lichess'ten jeton al"
            setOnClickListener {
                startActivity(Intent(Intent.ACTION_VIEW,
                    Uri.parse(kopru.callAttr("yayin_jeton_adresi").toString())))
            }
        }
        val gorunurlukler = listOf("public", "unlisted", "private")
        val gorunurluk = Spinner(this).apply {
            adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item,
                listOf("Herkese açık", "Yalnız bağlantıyı bilenler", "Yalnız ben"))
            setSelection(gorunurlukler.indexOf(ayarlar.getString("lichess_gorunurluk", "public")).coerceAtLeast(0))
        }
        kutu.addView(etiket("Lichess (gönderim Diğer > Lichess'e gönder ile, elle)"))
        kutu.addView(etiket("Lichess jetonu (study:write izni)")); kutu.addView(jeton); kutu.addView(jetonAl)
        kutu.addView(etiket("Yayını kimler görsün")); kutu.addView(gorunurluk)
        AlertDialog.Builder(this).setTitle("Ayarlar").setView(ScrollView(this).apply { addView(kutu) })
            .setPositiveButton("Kaydet") { _, _ ->
                val fenMetni = fen.text.toString().trim()
                val eskiVideo = videoCozunurlugu()
                val sureMetni = saatSure.text.toString().trim()
                val sureUygun = Regex("[0-9]{1,3}(:[0-5]?[0-9]){0,2}").matches(sureMetni)
                if (!sureUygun) uyar("Sanal saat süresi anlaşılmadı, eskisi kaldı (ör. 10 ya da 1:30:00).")
                ayarlar.edit()
                    .putString("saat_modu", saatModlari[saatModu.selectedItemPosition])
                    .putString("saat_sure", if (sureUygun) sureMetni else ayarlar.getString("saat_sure", "10"))
                    .putString("saat_ekleme", (saatEkleme.text.toString().trim().toIntOrNull() ?: 0).toString())
                    .putString("video_cozunurluk", videoSecenekleri[videoCoz.selectedItemPosition])
                    .putString("beyaz_adi", beyazAdi.text.toString().trim())
                    .putString("siyah_adi", siyahAdi.text.toString().trim())
                    .apply { turnuvaKutulari.forEach { (k, e) -> putString(k, e.text.toString().trim()) } }
                    .putString("beyaz", yonler[yon.selectedItemPosition])
                    .putString("baslangic", when (baslangic.checkedRadioButtonId) {
                        devam.id -> "devam"; fenSec.id -> "fen"; else -> "yeni" })
                    .putString("fen", fenMetni)
                    .putString("sira", if (fenMetni.split(" ").getOrNull(1) == "b") "siyah" else "beyaz")
                    .putBoolean("hemen", hemen.isChecked)
                    .putString("cozunurluk", if (yuksek.isChecked) "yuksek" else "dusuk")
                    .putString("lichess_jeton", jeton.text.toString().trim())
                    .putString("lichess_gorunurluk", gorunurlukler[gorunurluk.selectedItemPosition])
                    .apply()
                videoCozunurluguDegisti(eskiVideo)
                oyuncuAdlariniGoster()
                ayarlariBildir()
                if (calisiyor) {
                    kopru.callAttr("komut", "adlar", JSONArray(listOf(
                        ayarlar.getString("beyaz_adi", "Beyaz"), ayarlar.getString("siyah_adi", "Siyah"))).toString())
                    kopru.callAttr("komut", "turnuva", turnuvaJson())
                    saatAyariniGonder()
                    uyar("Oyuncu adları, turnuva bilgileri ve saat seçimi hemen geçerli; diğer ayarlar bir sonraki Başlat'ta.")
                }
            }
            .setNegativeButton("Vazgeç", null).show()
    }

    // ------------------------------------------------------------ bilgisayardan yonetim, Lichess

    /** Dijital tahtada kareye basili tutunca: kaydi duzelt ya da kameraya yeniden ogret. */
    private fun kareMenusu(sq: Int) {
        if (!calisiyor) { uyar("Önce Başlat'a basın."); return }
        val ad = "${'a' + sq % 8}${sq / 8 + 1}"
        val adlar = listOf("şah", "vezir", "kale", "fil", "at", "piyon")
        val harfler = "KQRBNP"
        val secenekler = mutableListOf("Boş")
        secenekler += adlar.map { "Beyaz $it" }
        secenekler += adlar.map { "Siyah $it" }
        secenekler += "Kayıt doğru, kamera $ad karesini yanlış görüyor: yeniden öğren"
        secenekler += "Tüm kırmızı kareleri yeniden öğren"
        AlertDialog.Builder(this).setTitle("$ad karesi: gerçekte ne var?")
            .setItems(secenekler.toTypedArray()) { _, i ->
                when {
                    i == 0 -> kopru.callAttr("kare_duzenle", sq, null)
                    i in 1..6 -> kopru.callAttr("kare_duzenle", sq, harfler[i - 1].toString())
                    i in 7..12 -> kopru.callAttr("kare_duzenle", sq, harfler[i - 7].lowercase())
                    i == 13 -> kopru.callAttr("komut", "kare", sq)
                    else -> kopru.callAttr("komut", "kare", null)
                }
            }
            .setNegativeButton("Vazgeç", null).show()
    }

    private fun sonucGir() {
        val adlar = arrayOf("1-0 (Beyaz kazandı)", "0-1 (Siyah kazandı)", "½-½ (Berabere)", "Sonucu sil (oyun sürüyor)")
        val degerler = arrayOf("1-0", "0-1", "1/2-1/2", "*")
        AlertDialog.Builder(this).setTitle("Oyunun sonucu")
            .setItems(adlar) { _, i -> kopru.callAttr("komut", "sonuc", degerler[i]) }
            .setNegativeButton("Vazgeç", null).show()
    }

    /** Biten oyunlar: sec, paylas ya da Lichess'e gonder. */
    private fun arsivGoster() {
        val oyunlar = JSONArray(kopru.callAttr("kayitli_oyunlar", filesDir.absolutePath).toString())
        if (oyunlar.length() == 0) { uyar("Kayıtlı oyun yok."); return }
        val adlar = (0 until oyunlar.length()).map {
            val o = oyunlar.getJSONObject(it); "${o.optString("ad")}\n${o.optString("ozet")}"
        }
        AlertDialog.Builder(this).setTitle("Kayıtlı oyunlar")
            .setItems(adlar.toTypedArray()) { _, i ->
                val o = oyunlar.getJSONObject(i)
                AlertDialog.Builder(this).setTitle(o.optString("ad")).setMessage(o.optString("ozet"))
                    .setPositiveButton("Paylaş (PGN)") { _, _ -> dosyaPaylas(File(o.optString("yol"))) }
                    .setNeutralButton("Lichess'e gönder") { _, _ ->
                        val jeton = lichessJetonu() ?: return@setNeutralButton
                        kopru.callAttr("yayin_dosya_gonder", filesDir.absolutePath, jeton,
                            ayarlar.getString("lichess_gorunurluk", "public"), lichessBasligi(), o.optString("yol"))
                        uyar("Oyun Lichess'e gönderiliyor. Bağlantı: Diğer > Lichess'e gönder.")
                    }
                    .setNegativeButton("Kapat", null).show()
            }
            .setNegativeButton("Kapat", null).show()
    }

    private fun dosyaPaylas(dosya: File, tur: String = "application/x-chess-pgn", baslik: String = "Oyunu paylaş") {
        val uri = FileProvider.getUriForFile(this, "$packageName.dosyalar", dosya)
        startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).apply {
            type = tur; putExtra(Intent.EXTRA_STREAM, uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }, baslik))
    }

    private fun lichessJetonu(): String? {
        val jeton = ayarlar.getString("lichess_jeton", "")!!.trim()
        if (jeton.isEmpty()) {
            AlertDialog.Builder(this).setTitle("Lichess")
                .setMessage("Önce Ayarlar'dan Lichess jetonunuzu girin (Lichess'ten jeton al düğmesi).")
                .setPositiveButton("Ayarlar") { _, _ -> ayarlariAc() }
                .setNegativeButton("Kapat", null).show()
            return null
        }
        return jeton
    }

    private fun lichessBasligi() =
        "${ayarlar.getString("beyaz_adi", "Beyaz")} - ${ayarlar.getString("siyah_adi", "Siyah")}"

    private val gecikmeler = listOf(0, 60, 300, 600, 900, 1800)
    private val gecikmeAdlari = listOf("Gecikmesiz", "1 dakika gecikmeli", "5 dakika gecikmeli",
        "10 dakika gecikmeli", "15 dakika gecikmeli", "30 dakika gecikmeli")

    /** Diger > Lichess'e gonder: su anki oyunu (istenen gecikmeyle) ya da kayitli bir oyunu gonder. */
    private fun yayinGoster() {
        val d = JSONObject(kopru.callAttr("yayin_durum_json").toString())
        val url = d.optString("url", "")
        val gonderiyor = d.optBoolean("calisiyor", false)
        val secenekler = mutableListOf<String>()
        val isler = mutableListOf<() -> Unit>()
        if (gonderiyor) {
            secenekler += "Gönderimi durdur"; isler += { kopru.callAttr("yayin_durdur"); uyar("Lichess gönderimi durduruldu.") }
        }
        secenekler += "Bu oyunu canlı gönder"; isler += { gecikmeSec() }
        secenekler += "Kayıtlı bir oyunu gönder"; isler += { kayitliOyunSec() }
        if (url.isNotEmpty()) {
            secenekler += "Yayını aç"; isler += { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
            secenekler += "Yayın bağlantısını paylaş"; isler += {
                startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).apply {
                    type = "text/plain"; putExtra(Intent.EXTRA_TEXT, url)
                }, "Yayın bağlantısı"))
            }
        }
        val baslik = if (gonderiyor) "Lichess: gönderiliyor" else "Lichess'e gönder"
        val v = TextView(this).apply {
            val p = (16 * resources.displayMetrics.density).toInt()
            setPadding(p, p / 2, p, 0)
            text = (if (url.isNotEmpty()) "$url\n" else "") + d.optString("mesaj", "Henüz gönderilmedi.")
        }
        AlertDialog.Builder(this).setTitle(baslik).setView(v)
            .setItems(secenekler.toTypedArray()) { _, i -> isler[i]() }
            .setNegativeButton("Kapat", null).show()
    }

    private fun gecikmeSec() {
        if (!calisiyor) { uyar("Önce Başlat'a basın."); return }
        val jeton = lichessJetonu() ?: return
        AlertDialog.Builder(this).setTitle("Bu oyun Lichess'e nasıl gitsin?")
            .setItems(gecikmeAdlari.toTypedArray()) { _, i ->
                kopru.callAttr("yayin_baslat", filesDir.absolutePath, jeton,
                    ayarlar.getString("lichess_gorunurluk", "public"), lichessBasligi(), gecikmeler[i])
                uyar("Lichess gönderimi başladı (${gecikmeAdlari[i]}). Bağlantı: Diğer > Lichess'e gönder.")
            }
            .setNegativeButton("Vazgeç", null).show()
    }

    private fun kayitliOyunSec() {
        val jeton = lichessJetonu() ?: return
        val oyunlar = JSONArray(kopru.callAttr("kayitli_oyunlar", filesDir.absolutePath).toString())
        if (oyunlar.length() == 0) { uyar("Kayıtlı oyun yok."); return }
        val adlar = (0 until oyunlar.length()).map {
            val o = oyunlar.getJSONObject(it); "${o.optString("ad")}\n${o.optString("ozet")}"
        }
        AlertDialog.Builder(this).setTitle("Hangi oyun gönderilsin?")
            .setItems(adlar.toTypedArray()) { _, i ->
                kopru.callAttr("yayin_dosya_gonder", filesDir.absolutePath, jeton,
                    ayarlar.getString("lichess_gorunurluk", "public"), lichessBasligi(),
                    oyunlar.getJSONObject(i).optString("yol"))
                uyar("Oyun Lichess'e gönderiliyor. Bağlantı: Diğer > Lichess'e gönder.")
            }
            .setNegativeButton("Vazgeç", null).show()
    }

    private fun uzakGoster() {
        val hata = uzakBilgi.optString("hata", "")
        if (uzakBilgi.isNull("adres") || uzakBilgi.optString("adres").isEmpty()) {
            uyar("Sunucu açılamadı. $hata"); return
        }
        // Adres her seferinde yeniden alinir (Wi-Fi degismis olabilir)
        uzakBilgi = JSONObject(kopru.callAttr("uzak_baslat", filesDir.absolutePath, 8080).toString())
        val adres = uzakBilgi.optString("adres")
        val pin = uzakBilgi.optString("pin")
        val pinli = "$adres/?pin=$pin"
        AlertDialog.Builder(this).setTitle("Bilgisayardan yönet")
            .setMessage("Telefon ve bilgisayar aynı Wi-Fi'da olsun. Bilgisayarın tarayıcısına yazın:\n\n" +
                "$adres\n\nPIN: $pin\n\nSayfada tahta, saatler, hamleler ve tüm düğmeler vardır. " +
                "Başlat'a bastıktan sonra telefonun ekranı kapalıyken de çalışır.")
            .setPositiveButton("Bağlantıyı paylaş") { _, _ ->
                startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).apply {
                    type = "text/plain"; putExtra(Intent.EXTRA_TEXT, pinli)
                }, "Bilgisayara gönder"))
            }
            .setNegativeButton("Kapat", null).show()
    }

    private fun taniPaylas() {
        val yollar = JSONArray(kopru.callAttr("tani_dosyalari").toString())
        val uriler = ArrayList<Uri>()
        for (i in 0 until yollar.length()) {
            uriler.add(FileProvider.getUriForFile(this, "$packageName.dosyalar", File(yollar.getString(i))))
        }
        if (uriler.isEmpty()) { uyar("Paylaşılacak dosya yok."); return }
        val niyet = Intent(Intent.ACTION_SEND_MULTIPLE).apply {
            type = "*/*"
            putParcelableArrayListExtra(Intent.EXTRA_STREAM, uriler)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        startActivity(Intent.createChooser(niyet, "Sorun bildir"))
    }

    private fun pgnPaylas() {
        val dosya = File(kopru.callAttr("pgn_yolu").toString())
        if (!dosya.exists()) {
            uyar("Henüz PGN yok.")
            return
        }
        val uri = FileProvider.getUriForFile(this, "$packageName.dosyalar", dosya)
        val niyet = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_STREAM, uri)
            putExtra(Intent.EXTRA_TEXT, kopru.callAttr("pgn_metni").toString())
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        startActivity(Intent.createChooser(niyet, "PGN paylaş"))
    }

    private fun uyar(metin: String) = Toast.makeText(this, metin, Toast.LENGTH_LONG).show()
}
