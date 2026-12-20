package com.matheus.controlemxq;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.view.HapticFeedbackConstants;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;

/**
 * Touchpad estilo controle do Google TV: deslizar = setas, toque = OK, segurar = OK longo.
 */
public final class TouchpadView extends View {

    private final Tv tv;
    private final Paint bg = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint txt = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint dot = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF rect = new RectF();
    private final float step, density;

    private float lastX, lastY, accX, accY, touchX = -1, touchY = -1;
    private long downAt;
    private boolean moved, longFired;

    private final Runnable longPress = new Runnable() {
        @Override public void run() {
            if (!moved) {
                longFired = true;
                performHapticFeedback(HapticFeedbackConstants.LONG_PRESS);
                tv.longKey(KeyEvent.KEYCODE_DPAD_CENTER);
            }
        }
    };

    public TouchpadView(Context c, Tv tv) {
        super(c);
        this.tv = tv;
        density = c.getResources().getDisplayMetrics().density;
        step = 42 * density;
        bg.setColor(Ui.CARD);
        txt.setColor(Ui.MUTED);
        txt.setTextAlign(Paint.Align.CENTER);
        txt.setTextSize(14 * density);
        dot.setColor(Ui.ACCENT);
        dot.setAlpha(90);
        setHapticFeedbackEnabled(true);
    }

    @Override
    protected void onDraw(Canvas c) {
        rect.set(0, 0, getWidth(), getHeight());
        float r = 24 * density;
        c.drawRoundRect(rect, r, r, bg);
        float cy = getHeight() / 2f;
        c.drawText("Deslize para navegar", getWidth() / 2f, cy - 22 * density, txt);
        c.drawText("Toque = OK   •   Segure = menu", getWidth() / 2f, cy + 4 * density, txt);
        c.drawText("(funciona no escuro, sem olhar o celular)", getWidth() / 2f, cy + 30 * density, txt);
        if (touchX >= 0) c.drawCircle(touchX, touchY, 34 * density, dot);
    }

    @Override
    public boolean onTouchEvent(MotionEvent e) {
        switch (e.getActionMasked()) {
            case MotionEvent.ACTION_DOWN:
                lastX = touchX = e.getX();
                lastY = touchY = e.getY();
                accX = accY = 0;
                moved = longFired = false;
                downAt = System.currentTimeMillis();
                postDelayed(longPress, 550);
                invalidate();
                return true;
            case MotionEvent.ACTION_MOVE:
                accX += e.getX() - lastX;
                accY += e.getY() - lastY;
                lastX = touchX = e.getX();
                lastY = touchY = e.getY();
                boolean horizontal = Math.abs(accX) > Math.abs(accY);
                if (horizontal && Math.abs(accX) >= step) {
                    fire(accX > 0 ? KeyEvent.KEYCODE_DPAD_RIGHT : KeyEvent.KEYCODE_DPAD_LEFT);
                    accX -= Math.signum(accX) * step;
                    accY = 0;
                } else if (!horizontal && Math.abs(accY) >= step) {
                    fire(accY > 0 ? KeyEvent.KEYCODE_DPAD_DOWN : KeyEvent.KEYCODE_DPAD_UP);
                    accY -= Math.signum(accY) * step;
                    accX = 0;
                }
                invalidate();
                return true;
            case MotionEvent.ACTION_UP:
                removeCallbacks(longPress);
                if (!moved && !longFired && System.currentTimeMillis() - downAt < 550) {
                    performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY);
                    tv.key(KeyEvent.KEYCODE_DPAD_CENTER);
                }
                touchX = touchY = -1;
                invalidate();
                return true;
            case MotionEvent.ACTION_CANCEL:
                removeCallbacks(longPress);
                touchX = touchY = -1;
                invalidate();
                return true;
            default:
                return true;
        }
    }

    private void fire(int code) {
        moved = true;
        removeCallbacks(longPress);
        performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY);
        tv.key(code);
    }
}
