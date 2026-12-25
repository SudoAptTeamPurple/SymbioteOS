/*
 * Symbiote base: line icons drawn in code (no image files), 24-unit grid, round caps.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.base;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.view.View;

public class Icon extends View {
    public static final int CLOCK = 0, ALARM = 1, TIMER = 2, STOPWATCH = 3, PLUS = 4, GEAR = 5, TRASH = 6,
            GLOBE = 7, CLOSE = 8, PLAY = 9, PAUSE = 10, FLAG = 11, RESET = 12, BELL_OFF = 13, CHECK = 14,
            DIALPAD = 15, PERSON = 16, PHONE = 17, MESSAGE = 18, SEARCH = 19, MIC = 20;

    private final int kind;
    private int color;
    private final Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path path = new Path();
    private final RectF r = new RectF();

    public Icon(Context c, int kind, int color) {
        super(c);
        this.kind = kind;
        this.color = color;
        p.setStyle(Paint.Style.STROKE);
        p.setStrokeCap(Paint.Cap.ROUND);
        p.setStrokeJoin(Paint.Join.ROUND);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
    }

    public void setColor(int c) { color = c; invalidate(); }

    @Override protected void onDraw(Canvas cv) {
        float s = Math.min(getWidth(), getHeight()) / 24f;
        cv.save();
        cv.translate((getWidth() - 24 * s) / 2f, (getHeight() - 24 * s) / 2f);
        cv.scale(s, s);
        p.setColor(color);
        p.setStrokeWidth(2f);
        p.setStyle(Paint.Style.STROKE);
        path.reset();
        switch (kind) {
            case CLOCK:
                cv.drawCircle(12, 12, 9, p);
                line(cv, 12, 7, 12, 12); line(cv, 12, 12, 15.5f, 14);
                break;
            case ALARM:
                cv.drawCircle(12, 13, 7.5f, p);
                line(cv, 12, 9.5f, 12, 13); line(cv, 12, 13, 14.5f, 14.5f);
                line(cv, 4, 6, 7, 3.5f); line(cv, 20, 6, 17, 3.5f);
                line(cv, 7, 19.5f, 5.5f, 21.5f); line(cv, 17, 19.5f, 18.5f, 21.5f);
                break;
            case TIMER:
                line(cv, 7, 3, 17, 3); line(cv, 7, 21, 17, 21);
                path.moveTo(8, 3); path.cubicTo(8, 9, 12, 9, 12, 12); path.cubicTo(12, 15, 8, 15, 8, 21);
                path.moveTo(16, 3); path.cubicTo(16, 9, 12, 9, 12, 12); path.cubicTo(12, 15, 16, 15, 16, 21);
                cv.drawPath(path, p);
                break;
            case STOPWATCH:
                cv.drawCircle(12, 13.5f, 7.5f, p);
                line(cv, 10, 2.5f, 14, 2.5f); line(cv, 12, 2.5f, 12, 6);
                line(cv, 12, 13.5f, 12, 9.5f); line(cv, 18, 6.5f, 19.5f, 5);
                break;
            case PLUS:
                line(cv, 12, 5, 12, 19); line(cv, 5, 12, 19, 12);
                break;
            case GEAR:
                cv.drawCircle(12, 12, 3, p);
                for (int i = 0; i < 8; i++) {
                    double a = Math.PI * i / 4;
                    line(cv, 12 + (float) Math.cos(a) * 6, 12 + (float) Math.sin(a) * 6,
                            12 + (float) Math.cos(a) * 9, 12 + (float) Math.sin(a) * 9);
                }
                cv.drawCircle(12, 12, 6, p);
                break;
            case TRASH:
                line(cv, 4, 6.5f, 20, 6.5f); line(cv, 9.5f, 3.5f, 14.5f, 3.5f);
                path.moveTo(6, 6.5f); path.lineTo(7, 20.5f); path.lineTo(17, 20.5f); path.lineTo(18, 6.5f);
                cv.drawPath(path, p);
                line(cv, 10, 10.5f, 10, 16.5f); line(cv, 14, 10.5f, 14, 16.5f);
                break;
            case GLOBE:
                cv.drawCircle(12, 12, 9, p);
                r.set(8, 3, 16, 21); cv.drawOval(r, p);
                line(cv, 3, 12, 21, 12);
                break;
            case CLOSE:
                line(cv, 6, 6, 18, 18); line(cv, 18, 6, 6, 18);
                break;
            case PLAY:
                p.setStyle(Paint.Style.FILL);
                path.moveTo(8, 5); path.lineTo(19, 12); path.lineTo(8, 19); path.close();
                cv.drawPath(path, p);
                break;
            case PAUSE:
                p.setStrokeWidth(3.2f);
                line(cv, 8.5f, 5.5f, 8.5f, 18.5f); line(cv, 15.5f, 5.5f, 15.5f, 18.5f);
                break;
            case FLAG:
                line(cv, 6, 21, 6, 3.5f);
                path.moveTo(6, 4); path.lineTo(18, 4); path.lineTo(15, 8.5f); path.lineTo(18, 13); path.lineTo(6, 13);
                cv.drawPath(path, p);
                break;
            case RESET:
                r.set(4, 4, 20, 20);
                cv.drawArc(r, -60, 300, false, p);
                line(cv, 16, 2.8f, 16.2f, 6.6f); line(cv, 16.2f, 6.6f, 12.5f, 6.8f);
                break;
            case BELL_OFF:
                path.moveTo(6, 17); path.lineTo(6, 11); path.cubicTo(6, 5, 18, 5, 18, 11); path.lineTo(18, 17); path.close();
                cv.drawPath(path, p);
                line(cv, 10, 20, 14, 20); line(cv, 3, 3, 21, 21);
                break;
            case CHECK:
                path.moveTo(5, 12.5f); path.lineTo(10, 17.5f); path.lineTo(19, 7);
                cv.drawPath(path, p);
                break;
            case DIALPAD:
                p.setStyle(Paint.Style.FILL);
                for (int yy = 0; yy < 4; yy++) for (int xx = 0; xx < 3; xx++) {
                    if (yy == 3 && xx != 1) continue;
                    cv.drawCircle(6 + xx * 6, 3.5f + yy * 5.7f, 1.9f, p);
                }
                break;
            case MIC:
                r.set(9, 3, 15, 14); cv.drawRoundRect(r, 3, 3, p);
                r.set(5.5f, 5, 18.5f, 17.5f); cv.drawArc(r, 0, 180, false, p);
                line(cv, 12, 17.5f, 12, 21); line(cv, 8.5f, 21, 15.5f, 21);
                break;
            case PERSON:
                cv.drawCircle(12, 8, 4, p);
                path.moveTo(4, 21); path.cubicTo(4, 14, 20, 14, 20, 21);
                cv.drawPath(path, p);
                break;
            case PHONE:
                path.moveTo(6.5f, 3.5f); path.lineTo(9.5f, 3.5f); path.lineTo(11, 8); path.lineTo(8.8f, 9.6f);
                path.cubicTo(10, 12.3f, 11.7f, 14, 14.4f, 15.2f); path.lineTo(16, 13); path.lineTo(20.5f, 14.5f);
                path.lineTo(20.5f, 17.5f); path.cubicTo(20.5f, 19.5f, 19, 20.5f, 17, 20.5f);
                path.cubicTo(10, 20, 4, 14, 3.5f, 7); path.cubicTo(3.5f, 5, 4.5f, 3.5f, 6.5f, 3.5f); path.close();
                cv.drawPath(path, p);
                break;
            case MESSAGE:
                path.moveTo(4, 5); path.lineTo(20, 5); path.lineTo(20, 16); path.lineTo(10, 16); path.lineTo(5.5f, 20);
                path.lineTo(6, 16); path.lineTo(4, 16); path.close();
                cv.drawPath(path, p);
                break;
            case SEARCH:
                cv.drawCircle(10.5f, 10.5f, 6, p);
                line(cv, 15, 15, 20, 20);
                break;
        }
        cv.restore();
    }

    private void line(Canvas cv, float a, float b, float c, float d) { cv.drawLine(a, b, c, d, p); }
}
