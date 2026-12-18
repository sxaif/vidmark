package io.vidmark.app.config;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

class RequestIdFilterTest {

    private final RequestIdFilter filter = new RequestIdFilter();

    @Test
    void echoesAValidRequestId() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest();
        MockHttpServletResponse response = new MockHttpServletResponse();
        request.addHeader(RequestIdFilter.HEADER, "abc12345");

        filter.doFilter(request, response, new MockFilterChain());

        assertEquals("abc12345", request.getAttribute(RequestIdFilter.ATTRIBUTE));
        assertEquals("abc12345", response.getHeader(RequestIdFilter.HEADER));
    }

    @Test
    void replacesAnInvalidRequestId() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest();
        MockHttpServletResponse response = new MockHttpServletResponse();
        request.addHeader(RequestIdFilter.HEADER, "bad id!");

        filter.doFilter(request, response, new MockFilterChain());

        Object attribute = request.getAttribute(RequestIdFilter.ATTRIBUTE);
        assertNotNull(attribute);
        assertNotEquals("bad id!", attribute);
        assertTrue(attribute.toString().matches("[A-Za-z0-9_-]{8,64}"));
        assertEquals(attribute.toString(), response.getHeader(RequestIdFilter.HEADER));
    }
}
