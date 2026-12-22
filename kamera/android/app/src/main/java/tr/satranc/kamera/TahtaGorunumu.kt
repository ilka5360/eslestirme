package tr.satranc.kamera

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.util.AttributeSet
import android.view.GestureDetector
import android.view.MotionEvent
import android.view.View

/**
 * Dijital tahta: Windows programindaki "Tahta" sekmesinin telefondaki karsiligi.
 * Ustte siyahin, altta beyazin adi ve saati; ortada tahta (son hamle sari, sah cekilince kirmizi).
 */
class TahtaGorunumu @JvmOverloads constructor(
    context: Context, attrs: AttributeSet? = null
) : View(context, attrs) {

    var fen: String = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
    var sonHamle: Pair<Int, Int>? = null
    var sahKare: Int? = null
    var beyazAdi = "Beyaz"
    var siyahAdi = "Siyah"
    var beyazSaat: String? = null
    var siyahSaat: String? = null
    var akanSaat: String? = null      // "beyaz" / "siyah" / null
    var siraBeyazda = true
    var uyumsuz: Set<Int> = emptySet()          // kameranin kayittan farkli gordugu kareler (kirmizi nokta)
    var kareBasiliTutuldu: ((Int) -> Unit)? = null

    private var tahtaX0 = 0f
    private var tahtaY0 = 0f
    private var kareBoy = 1f
    private val algilayici = GestureDetector(context, object : GestureDetector.SimpleOnGestureListener() {
        override fun onDown(e: MotionEvent) = true
        override fun onLongPress(e: MotionEvent) {
            val c = ((e.x - tahtaX0) / kareBoy).toInt()
            val r = ((e.y - tahtaY0) / kareBoy).toInt()
            if (e.x >= tahtaX0 && e.y >= tahtaY0 && c in 0..7 && r in 0..7) kareBasiliTutuldu?.invoke((7 - r) * 8 + c)
        }
    })

    override fun onTouchEvent(event: MotionEvent): Boolean {
        algilayici.onTouchEvent(event)
        if (event.action == MotionEvent.ACTION_UP) performClick()
        return true
    }

    override fun performClick(): Boolean = super.performClick()

    private val acik = Color.rgb(240, 217, 181)
    private val koyu = Color.rgb(181, 136, 99)
    private val sonRenk = Color.argb(150, 205, 210, 106)
    private val sahRenk = Color.argb(190, 220, 40, 40)
    private val boya = Paint(Paint.ANTI_ALIAS_FLAG)
    private val tasDolgu = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        textAlign = Paint.Align.CENTER
        typeface = Typeface.DEFAULT
    }
    private val tasCizgi = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        textAlign = Paint.Align.CENTER
        style = Paint.Style.STROKE
        typeface = Typeface.DEFAULT
    }
    private val yazi = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE }

    // Dolu taslar her iki renkte kullanilir, rengi boya verir. \uFE0E: emoji degil yazi olarak ciz.
    private val simge = mapOf(
        'k' to "\u265A\uFE0E", 'q' to "\u265B\uFE0E", 'r' to "\u265C\uFE0E",
        'b' to "\u265D\uFE0E", 'n' to "\u265E\uFE0E", 'p' to "\u265F\uFE0E"
    )

    fun guncelle() = invalidate()

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val w = MeasureSpec.getSize(widthMeasureSpec)
        val h = MeasureSpec.getSize(heightMeasureSpec)
        setMeasuredDimension(w, h)
    }

    override fun onDraw(canvas: Canvas) {
        val serit = (height * 0.09f).coerceAtLeast(56f)
        val tahta = minOf(width.toFloat(), height - 2 * serit)
        val x0 = (width - tahta) / 2f
        val y0 = serit + (height - 2 * serit - tahta) / 2f
        val kare = tahta / 8f
        tahtaX0 = x0; tahtaY0 = y0; kareBoy = kare

        oyuncuSeridi(canvas, x0, y0 - serit, tahta, serit, siyahAdi, siyahSaat, akanSaat == "siyah", !siraBeyazda)
        oyuncuSeridi(canvas, x0, y0 + tahta, tahta, serit, beyazAdi, beyazSaat, akanSaat == "beyaz", siraBeyazda)

        // kareler (beyaz altta: ekran satiri 0 = 8. sira)
        for (r in 0 until 8) for (c in 0 until 8) {
            val sq = (7 - r) * 8 + c
            boya.color = if ((r + c) % 2 == 0) acik else koyu
            val dik = RectF(x0 + c * kare, y0 + r * kare, x0 + (c + 1) * kare, y0 + (r + 1) * kare)
            canvas.drawRect(dik, boya)
            sonHamle?.let { if (sq == it.first || sq == it.second) { boya.color = sonRenk; canvas.drawRect(dik, boya) } }
            if (sq == sahKare) { boya.color = sahRenk; canvas.drawRect(dik, boya) }
        }
        // kirmizi noktalar: kamera bu karede kayittan farkli bir sey goruyor (basili tutunca duzeltilir)
        for (sq in uyumsuz) {
            val r = 7 - sq / 8; val c = sq % 8
            val cx = x0 + c * kare + kare * 0.82f; val cy = y0 + r * kare + kare * 0.18f
            boya.color = Color.WHITE; canvas.drawCircle(cx, cy, kare * 0.11f, boya)
            boya.color = Color.rgb(220, 0, 0); canvas.drawCircle(cx, cy, kare * 0.08f, boya)
        }
        // koordinatlar
        yazi.textSize = kare * 0.2f
        for (i in 0 until 8) {
            yazi.color = if (i % 2 == 0) koyu else acik
            canvas.drawText("${'a' + i}", x0 + (i + 1) * kare - kare * 0.2f, y0 + tahta - kare * 0.06f, yazi)
            yazi.color = if (i % 2 == 0) koyu else acik
            canvas.drawText("${8 - i}", x0 + kare * 0.05f, y0 + i * kare + kare * 0.22f, yazi)
        }
        // taslar
        tasDolgu.textSize = kare * 0.82f
        tasCizgi.textSize = kare * 0.82f
        tasCizgi.strokeWidth = kare * 0.035f
        val dizilis = fen.split(" ")[0].split("/")
        for (r in 0 until minOf(8, dizilis.size)) {
            var c = 0
            for (ch in dizilis[r]) {
                if (ch.isDigit()) { c += ch.digitToInt(); continue }
                val s = simge[ch.lowercaseChar()] ?: continue
                val cx = x0 + c * kare + kare / 2
                val cy = y0 + r * kare + kare * 0.78f
                if (ch.isUpperCase()) {
                    tasDolgu.color = Color.WHITE; tasCizgi.color = Color.rgb(40, 40, 40)
                } else {
                    tasDolgu.color = Color.rgb(25, 25, 25); tasCizgi.color = Color.rgb(200, 200, 200)
                }
                canvas.drawText(s, cx, cy, tasDolgu)
                canvas.drawText(s, cx, cy, tasCizgi)
                c++
            }
        }
    }

    private fun oyuncuSeridi(
        canvas: Canvas, x: Float, y: Float, w: Float, h: Float,
        ad: String, saat: String?, akiyor: Boolean, sirada: Boolean
    ) {
        boya.color = Color.rgb(38, 36, 33)
        canvas.drawRect(x, y, x + w, y + h, boya)
        yazi.color = if (sirada) Color.WHITE else Color.rgb(170, 170, 170)
        yazi.textSize = h * 0.38f
        yazi.isFakeBoldText = sirada
        canvas.drawText(ad, x + h * 0.2f, y + h * 0.63f, yazi)
        yazi.isFakeBoldText = false
        if (saat != null) {
            val kw = w * 0.32f
            boya.color = if (akiyor) Color.rgb(98, 153, 36) else Color.rgb(60, 58, 55)
            canvas.drawRoundRect(RectF(x + w - kw, y + h * 0.1f, x + w - h * 0.1f, y + h * 0.9f), 8f, 8f, boya)
            yazi.color = Color.WHITE
            yazi.textSize = h * 0.5f
            val tw = yazi.measureText(saat)
            canvas.drawText(saat, x + w - (kw + h * 0.1f) / 2 - tw / 2, y + h * 0.68f, yazi)
        }
    }
}
