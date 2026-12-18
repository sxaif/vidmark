package io.vidmark.shared.api;

import java.util.List;

public record PageResponse<T>(List<T> items, int offset, int limit, long total, boolean hasMore) {

    public PageResponse {
        items = List.copyOf(items);
    }

    public static <T> PageResponse<T> of(List<T> items, int offset, int limit, long total) {
        return new PageResponse<>(items, offset, limit, total, (long) offset + items.size() < total);
    }
}
