package io.github.rohitsinghcoder.foliovoice;

import java.net.URI;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class ShareLink {
    private static final Pattern URL = Pattern.compile("https?://[^\\s<>\"']+", Pattern.CASE_INSENSITIVE);

    static String first(CharSequence input) {
        if (input == null) return null;
        Matcher links = URL.matcher(input.subSequence(0, Math.min(input.length(), 32768)));
        while (links.find()) {
            String raw = links.group();
            if (raw.length() > 2048) continue;
            raw = raw.replaceFirst("[.,!?;:]+$", "");
            int brackets = 0;
            for (char ch : raw.toCharArray()) {
                if (ch == '(') brackets++;
                if (ch == ')') brackets--;
            }
            while (brackets < 0 && raw.endsWith(")")) {
                raw = raw.substring(0, raw.length() - 1);
                brackets++;
            }
            try {
                URI parsed = URI.create(raw);
                if (parsed.getHost() != null && parsed.getHost().contains(".")
                        && parsed.getUserInfo() == null) return raw;
            } catch (IllegalArgumentException ignored) { }
        }
        return null;
    }

    private ShareLink() { }
}
