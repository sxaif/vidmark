package io.vidmark.shared.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.UUID;
import org.junit.jupiter.api.Test;

class IdsTest {

    @Test
    void generatesVersion7Variant2() {
        UUID id = Ids.v7();
        assertEquals(7, id.version());
        assertEquals(2, id.variant());
    }

    @Test
    void isMonotonicWithinTheProcess() {
        UUID previous = Ids.v7();
        for (int i = 0; i < 10_000; i++) {
            UUID next = Ids.v7();
            assertTrue(previous.compareTo(next) < 0, "UUIDv7 must increase monotonically");
            previous = next;
        }
    }

    @Test
    void embedsTheCurrentTimestamp() {
        UUID id = Ids.v7();
        long millis = id.getMostSignificantBits() >>> 16;
        long now = System.currentTimeMillis();
        assertTrue(Math.abs(now - millis) < 5_000, "timestamp must be close to now");
    }
}
