// Checks Symbiote Calculator's math on a computer. Run like LogicTest (see README).
import os.symbiote.calculator.Calc;

public class CalcTest {
    static int fails = 0;
    static void eq(String e, boolean deg, String want) {
        String got;
        try { got = Calc.format(Calc.eval(e, deg)); } catch (Calc.Error x) { got = "ERR " + x.getMessage(); }
        if (!got.equals(want)) { fails++; System.out.println("FAIL " + e + " = " + got + ", want " + want); }
        else System.out.println("ok   " + e + " = " + got);
    }
    public static void main(String[] a) {
        eq("0.1+0.2", true, "0.3");
        eq("10^−14", true, "1E-14");
        eq("sin(180)", true, "0");
        eq("cos(90)", true, "0");
        eq("12.5×(3+4)÷2", true, "43.75");
        eq("2+3×4", true, "14");
        eq("10÷4", true, "2.5");
        eq("1÷3", true, "0.333333333333");
        eq("2π", true, "6.28318530718");
        eq("3(4+1)", true, "15");
        eq("−5+2", true, "-3");
        eq("−2^2", true, "-4");
        eq("2^3^2", true, "512");
        eq("2^−1", true, "0.5");
        eq("√9+5%", true, "3.05");
        eq("50%", true, "0.5");
        eq("5!", true, "120");
        eq("sin(30)", true, "0.5");
        eq("sin(180)", true, "0");
        eq("cos(π)", false, "-1");
        eq("log(1000)", true, "3");
        eq("ln(e)", true, "1");
        eq("(1+2", true, "3");
        eq("1÷0", true, "ERR Can't divide by 0");
        eq("√(−4)", true, "ERR No square root of a negative");
        eq("tan(90)", true, "ERR tan is undefined there");
        eq("ln(0)", true, "ERR ln needs a number above 0");
        eq("1..2", true, "ERR Two decimal points");
        eq("99999999^3", true, "9.9999997E23");
        eq("1.5E-20×2", true, "3E-20");
        eq("0.000001", true, "0.000001");
        System.out.println(fails == 0 ? "ALL PASSED" : fails + " FAILED");
        System.exit(fails == 0 ? 0 : 1);
    }
}
