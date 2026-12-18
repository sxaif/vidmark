package io.vidmark.shared.api;

import java.util.Map;

/**
 * The error object nested under the top-level {@code error} envelope member.
 */
public record ApiError(String code, String message, Map<String, Object> details, String requestId) {

    public ApiError {
        details = details == null ? Map.of() : Map.copyOf(details);
    }
}
