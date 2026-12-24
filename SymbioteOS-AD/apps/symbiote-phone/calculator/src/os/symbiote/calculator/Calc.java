/*
 * Symbiote Calculator
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.calculator;

import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;

/**
 * Evaluates what's typed, like "12.5×(3+4)÷2", "2π", "√9+5%", "sin(30)". Plain Java so it can be tested
 * on a computer. + − × ÷ are exact decimals (no 0.1+0.2 = 0.30000000000000004); powers, roots,
 * logs and trig use doubles, rounded to 15 significant digits.
 */
public final class Calc {
    public static final class Error extends Exception {
        public Error(String m) { super(m); }
    }

    static final MathContext MC = new MathContext(34, RoundingMode.HALF_EVEN);
    private final String s;
    private int i;
    private final boolean degrees;

    private Calc(String s, boolean degrees) { this.s = s; this.degrees = degrees; }

    /** Evaluates the whole expression; missing closing brackets are added. */
    public static BigDecimal eval(String expr, boolean degrees) throws Error {
        String e = expr.replace(" ", "");
        int open = 0;
        for (char c : e.toCharArray()) { if (c == '(') open++; else if (c == ')') open--; }
        StringBuilder sb = new StringBuilder(e);
        while (open-- > 0) sb.append(')');
        if (sb.length() == 0) throw new Error("Empty");
        Calc c = new Calc(sb.toString(), degrees);
        BigDecimal v = c.sum();
        if (c.i < c.s.length()) throw new Error("Check the expression");
        return v;
    }

    private char peek() { return i < s.length() ? s.charAt(i) : 0; }

    private BigDecimal sum() throws Error {
        BigDecimal v = product();
        while (true) {
            char c = peek();
            if (c == '+') { i++; v = v.add(product(), MC); }
            else if (c == '−' || c == '-') { i++; v = v.subtract(product(), MC); }
            else return v;
        }
    }

    private BigDecimal product() throws Error {
        BigDecimal v = unary();
        while (true) {
            char c = peek();
            if (c == '×' || c == '*') { i++; v = v.multiply(unary(), MC); }
            else if (c == '÷' || c == '/') {
                i++;
                BigDecimal d = unary();
                if (d.signum() == 0) throw new Error("Can't divide by 0");
                v = v.divide(d, MC);
            } else if (startsValue(c)) { v = v.multiply(unary(), MC); } // 2π, 3(4), 2√9
            else return v;
        }
    }

    private boolean startsValue(char c) {
        return c == '(' || c == 'π' || c == 'e' || c == '√' || Character.isLetter(c) && c != 'e' || Character.isDigit(c) || c == '.';
    }

    private BigDecimal unary() throws Error {
        char c = peek();
        if (c == '−' || c == '-') { i++; return unary().negate(); }
        if (c == '+') { i++; return unary(); }
        return power();
    }

    private BigDecimal power() throws Error {
        BigDecimal base = postfix();
        if (peek() == '^') {
            i++;
            BigDecimal exp = unary(); // right-associative: 2^3^2 = 2^9
            return pow(base, exp);
        }
        return base;
    }

    static BigDecimal pow(BigDecimal b, BigDecimal e) throws Error {
        if (e.signum() >= 0 && e.stripTrailingZeros().scale() <= 0 && e.compareTo(BigDecimal.valueOf(999)) <= 0) {
            return b.pow(e.intValueExact(), MC);
        }
        return fromDouble(Math.pow(b.doubleValue(), e.doubleValue()));
    }

    private BigDecimal postfix() throws Error {
        BigDecimal v = atom();
        while (true) {
            char c = peek();
            if (c == '%') { i++; v = v.divide(BigDecimal.valueOf(100), MC); }
            else if (c == '!') { i++; v = factorial(v); }
            else return v;
        }
    }

    static BigDecimal factorial(BigDecimal v) throws Error {
        if (v.signum() < 0 || v.stripTrailingZeros().scale() > 0 || v.compareTo(BigDecimal.valueOf(500)) > 0)
            throw new Error("Factorial needs a whole number up to 500");
        BigDecimal r = BigDecimal.ONE;
        for (int k = 2; k <= v.intValue(); k++) r = r.multiply(BigDecimal.valueOf(k));
        return r;
    }

    private BigDecimal atom() throws Error {
        char c = peek();
        if (c == '(') {
            i++;
            BigDecimal v = sum();
            if (peek() != ')') throw new Error("Check the brackets");
            i++;
            return v;
        }
        if (c == 'π') { i++; return new BigDecimal(Math.PI, MC); }
        if (c == '√') { i++; BigDecimal v = postfix(); if (v.signum() < 0) throw new Error("No square root of a negative"); return fromDouble(Math.sqrt(v.doubleValue())); }
        if (Character.isDigit(c) || c == '.') return number();
        if (Character.isLetter(c)) {
            int st = i;
            while (Character.isLetter(peek())) i++;
            String name = s.substring(st, i);
            if (name.equals("e")) return new BigDecimal(Math.E, MC);
            if (peek() != '(') throw new Error("Check the expression");
            BigDecimal arg = atom();
            return fn(name, arg.doubleValue());
        }
        throw new Error("Check the expression");
    }

    private BigDecimal number() throws Error {
        int st = i;
        boolean dot = false;
        while (Character.isDigit(peek()) || peek() == '.') {
            if (peek() == '.') { if (dot) throw new Error("Two decimal points"); dot = true; }
            i++;
        }
        String n = s.substring(st, i);
        if (n.equals(".")) throw new Error("Check the expression");
        if (peek() == 'E' ) { // scientific notation from a reused result, like 1.2E+20
            int save = i; i++;
            if (peek() == '+' || peek() == '-') i++;
            int ds = i;
            while (Character.isDigit(peek())) i++;
            if (i > ds) n = s.substring(st, i); else i = save;
        }
        return new BigDecimal(n);
    }

    private BigDecimal fn(String name, double x) throws Error {
        double r;
        double rad = degrees ? Math.toRadians(x) : x;
        switch (name) {
            case "sin": r = Math.sin(rad); break;
            case "cos": r = Math.cos(rad); break;
            case "tan":
                if (degrees && Math.abs(Math.IEEEremainder(x - 90, 180)) < 1e-12) throw new Error("tan is undefined there");
                r = Math.tan(rad); break;
            case "asin": r = Math.asin(x); if (degrees) r = Math.toDegrees(r); break;
            case "acos": r = Math.acos(x); if (degrees) r = Math.toDegrees(r); break;
            case "atan": r = Math.atan(x); if (degrees) r = Math.toDegrees(r); break;
            case "ln": if (x <= 0) throw new Error("ln needs a number above 0"); r = Math.log(x); break;
            case "log": if (x <= 0) throw new Error("log needs a number above 0"); r = Math.log10(x); break;
            default: throw new Error("Unknown function " + name);
        }
        // sin(180°) should be 0, not 1.2E-16. Only trig gets this snap, so 10^−14 and √(1E−30) stay right.
        if ((name.equals("sin") || name.equals("cos") || name.equals("tan")) && Math.abs(r) < 1e-13) return BigDecimal.ZERO;
        return fromDouble(r);
    }

    static BigDecimal fromDouble(double d) throws Error {
        if (Double.isNaN(d)) throw new Error("Not a number");
        if (Double.isInfinite(d)) throw new Error("Too big");
        BigDecimal b = new BigDecimal(d).round(new MathContext(15, RoundingMode.HALF_EVEN));
        return b;
    }

    /** Readable result: up to 12 decimals, grouping left to the display; very big or small numbers in E notation. */
    public static String format(BigDecimal v) {
        BigDecimal a = v.abs();
        if (a.signum() != 0 && (a.compareTo(new BigDecimal("1e15")) >= 0 || a.compareTo(new BigDecimal("1e-9")) < 0)) {
            BigDecimal r = v.round(new MathContext(10, RoundingMode.HALF_EVEN));
            String sci = String.format(java.util.Locale.US, "%.9E", r);
            String[] p = sci.split("E");
            String m = p[0].replaceAll("0+$", "").replaceAll("\\.$", "");
            int exp = Integer.parseInt(p[1]);
            return m + "E" + exp;
        }
        BigDecimal r = v.setScale(12, RoundingMode.HALF_EVEN).stripTrailingZeros();
        if (r.signum() == 0) return "0";
        return r.toPlainString();
    }
}
