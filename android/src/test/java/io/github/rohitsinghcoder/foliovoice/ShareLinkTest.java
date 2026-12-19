package io.github.rohitsinghcoder.foliovoice;

import org.junit.Test;
import static org.junit.Assert.*;

public final class ShareLinkTest {
    @Test public void threadWithParameters() {
        String post = "https://x.com/AnthropicAI/status/2133613460378243115?a=NnymYLahNRzVVF2qlRY&s=20";
        assertEquals(post, ShareLink.first("Read this\n" + post + " more"));
    }
    @Test public void rejectOtherInput() {
        assertNull(ShareLink.first(null));
        assertNull(ShareLink.first("file:///data/sample.pdf content://example.org/foo"));
        assertNull(ShareLink.first("https://u:p@example.com/foo"));
        assertNull(ShareLink.first("https://example.org/" + "x".repeat(2048)));
    }
    @Test public void keepBalancedParenthesesAndStripPunctuation() {
        assertEquals("https://example.org/a_(b)", ShareLink.first("See (https://example.org/a_(b))."));
    }
    @Test public void skipInvalidLinks() {
        assertEquals("https://example.com",ShareLink.first("https://localhost https://example.com https://example.org"));
    }
}
