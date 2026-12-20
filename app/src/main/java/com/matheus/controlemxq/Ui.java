package com.matheus.controlemxq;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.TextView;

/** Cores e "fábrica" de componentes — o app monta a interface por código, sem XML. */
final class Ui {
    static final int BG = Color.parseColor("#0E1014");
    static final int CARD = Color.parseColor("#1A1E26");
    static final int CARD_HI = Color.parseColor("#252B36");
    static final int TEXT = Color.parseColor("#EEF1F6");
    static final int MUTED = Color.parseColor("#8B94A5");
    static final int ACCENT = Color.parseColor("#3D8BFF");
    static final int OK = Color.parseColor("#2ECC71");
    static final int WARN = Color.parseColor("#F5A623");
    static final int DANGER = Color.parseColor("#E5484D");

    private Ui() {}

    static int dp(Context c, float v) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v,
                c.getResources().getDisplayMetrics()));
    }

    static GradientDrawable shape(int color, float radiusPx) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(color);
        g.setCornerRadius(radiusPx);
        return g;
    }

    static GradientDrawable oval(int color) {
        GradientDrawable g = new GradientDrawable();
        g.setShape(GradientDrawable.OVAL);
        g.setColor(color);
        return g;
    }

    static Drawable ripple(Drawable content) {
        return new RippleDrawable(ColorStateList.valueOf(Color.argb(70, 255, 255, 255)), content, null);
    }

    /** Botão arredondado. */
    static TextView button(Context c, String label, int color) {
        TextView b = new TextView(c);
        b.setText(label);
        b.setTextColor(TEXT);
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        b.setTypeface(Typeface.DEFAULT_BOLD);
        b.setGravity(Gravity.CENTER);
        b.setBackground(ripple(shape(color, dp(c, 16))));
        b.setMinHeight(dp(c, 54));
        b.setPadding(dp(c, 10), dp(c, 6), dp(c, 10), dp(c, 6));
        b.setClickable(true);
        b.setFocusable(true);
        b.setHapticFeedbackEnabled(true);
        return b;
    }

    /** Botão redondo (setas, OK, volume…). */
    static TextView round(Context c, String label, int color, int sizeDp, int textSp) {
        TextView b = new TextView(c);
        b.setText(label);
        b.setTextColor(TEXT);
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, textSp);
        b.setTypeface(Typeface.DEFAULT_BOLD);
        b.setGravity(Gravity.CENTER);
        b.setBackground(ripple(oval(color)));
        b.setClickable(true);
        b.setHapticFeedbackEnabled(true);
        b.setLayoutParams(new LinearLayout.LayoutParams(dp(c, sizeDp), dp(c, sizeDp)));
        return b;
    }

    static TextView label(Context c, String s, int sp, int color, boolean bold) {
        TextView t = new TextView(c);
        t.setText(s);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        t.setTextColor(color);
        if (bold) t.setTypeface(Typeface.DEFAULT_BOLD);
        return t;
    }

    static LinearLayout row(Context c) {
        LinearLayout l = new LinearLayout(c);
        l.setOrientation(LinearLayout.HORIZONTAL);
        l.setGravity(Gravity.CENTER);
        return l;
    }

    static LinearLayout column(Context c) {
        LinearLayout l = new LinearLayout(c);
        l.setOrientation(LinearLayout.VERTICAL);
        return l;
    }

    /** Parâmetros de peso igual para itens de uma linha, com margem. */
    static LinearLayout.LayoutParams weight(Context c, int marginDp) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        int m = dp(c, marginDp);
        p.setMargins(m, m, m, m);
        return p;
    }

    static LinearLayout.LayoutParams matchWrap(Context c, int topDp) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        p.topMargin = dp(c, topDp);
        return p;
    }

    static void setVisible(View v, boolean on) {
        v.setVisibility(on ? View.VISIBLE : View.GONE);
    }
}
