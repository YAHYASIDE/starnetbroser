package com.starnetbroser.localbrowser;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 🔢 The numbers of a sticker as they are really printed: what the reader took from the letters, put right by the printed code beside them
 * (ScreenCodes), and without one by Starlink's own writing - its numbers have no letter O and no letter I. Pure Java, JUnit-tested.
 */
final class PrintedCode {

    private PrintedCode() {}

    private static final Pattern TOKEN = Pattern.compile("(?<![A-Za-z0-9])[A-Za-z0-9][A-Za-z0-9-]{8,24}(?![A-Za-z0-9@])");
    private static final Pattern NUMBER = Pattern.compile("(?=(?:[A-Z-]*\\d){3})[A-Z0-9][A-Z0-9-]{8,24}");
    private static final Pattern STICKER = Pattern.compile("(?i)star ?link|(?<![a-z])(?:s ?/ ?n|p ?/ ?n|kit)(?![a-z])|(?<![a-z])kit(?=[a-z0-9-]*\\d{3})");

    /** `lines`: read from the picture; `codes`: what its printed codes say. */
    static List<String> fix(List<String> lines, List<String> codes) {
        List<String> exact = numbers(codes);
        boolean sticker = STICKER.matcher(String.join("\n", lines)).find();
        List<String> seen = new ArrayList<>();
        List<String> out = new ArrayList<>();
        for (String line : lines) {
            Matcher m = TOKEN.matcher(line);
            StringBuffer now = new StringBuffer();
            while (m.find()) {
                String right = right(m.group(), exact, sticker);
                if (exact.contains(right)) seen.add(right);
                m.appendReplacement(now, Matcher.quoteReplacement(right));
            }
            m.appendTail(now);
            out.add(now.toString());
        }
        for (String number : exact) if (!seen.contains(number)) out.add(number);
        return out;
    }

    /** Every Starlink-like number is one a printed code said. */
    static boolean sure(List<String> texts, List<String> codes) {
        List<String> exact = numbers(codes);
        boolean any = false;
        for (String text : texts) {
            if (!NUMBER.matcher(text).matches()) continue;
            if (!exact.contains(text)) return false;
            any = true;
        }
        return any;
    }

    private static List<String> numbers(List<String> codes) {
        List<String> out = new ArrayList<>();
        for (String code : codes) {
            if (code == null || code.contains("://")) continue;
            for (String part : code.split("[^A-Za-z0-9-]+")) if (NUMBER.matcher(part).matches() && part.matches(".*[A-Z].*") && !out.contains(part)) out.add(part);
        }
        return out;
    }

    private static String right(String read, List<String> exact, boolean sticker) {
        String alike = alike(read);
        for (String number : exact) if (alike.equals(alike(number))) return number;
        // one letter lost or read as another
        if (read.length() >= 12) for (String number : exact) if (DeviceIndex.distance(alike, alike(number), 1) <= 1) return number;
        if (!sticker || !NUMBER.matcher(read).matches() || read.startsWith("ACC-") || !read.matches(".*[A-Z].*")) return read;
        boolean kit = read.startsWith("KIT");
        return (kit ? "KIT" : "") + (kit ? read.substring(3) : read).replace('O', '0').replace('I', '1');
    }

    /** The letters and digits the eyes mix, as one. */
    private static String alike(String s) {
        StringBuilder out = new StringBuilder();
        for (char c : s.toUpperCase(java.util.Locale.ROOT).toCharArray()) {
            if (c == '-') continue;
            out.append(c == 'O' || c == 'Q' || c == 'D' ? '0' : c == 'I' || c == 'L' ? '1' : c == 'Z' ? '2' : c == 'S' ? '5' : c == 'G' ? '6' : c == 'B' ? '8' : c);
        }
        return out.toString();
    }
}
