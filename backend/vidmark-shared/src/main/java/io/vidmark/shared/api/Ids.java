package io.vidmark.shared.api;

import java.security.SecureRandom;
import java.util.UUID;

/**
 * Application-generated, time-ordered UUIDv7 identifiers.
 */
public final class Ids {

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final long TIMESTAMP_MASK = 0xFFFF_FFFF_FFFFL;
    private static final long VERSION_7 = 0x7000L;
    private static final long RAND_A_MASK = 0x0FFFL;
    private static final long VARIANT_10 = 0x8000_0000_0000_0000L;
    private static final long RAND_B_MASK = 0x3FFF_FFFF_FFFF_FFFFL;

    private static long lastTimestamp = -1L;
    private static int counter;

    private Ids() {
    }

    public static synchronized UUID v7() {
        long now = System.currentTimeMillis();
        if (now > lastTimestamp) {
            lastTimestamp = now;
            counter = RANDOM.nextInt(0x1000);
        } else {
            counter = (counter + 1) & 0x0FFF;
            if (counter == 0) {
                lastTimestamp++;
            }
        }

        long timestamp = lastTimestamp & TIMESTAMP_MASK;
        long randA = counter & RAND_A_MASK;
        long randB = RANDOM.nextLong() & RAND_B_MASK;
        long msb = (timestamp << 16) | VERSION_7 | randA;
        long lsb = VARIANT_10 | randB;
        return new UUID(msb, lsb);
    }
}
