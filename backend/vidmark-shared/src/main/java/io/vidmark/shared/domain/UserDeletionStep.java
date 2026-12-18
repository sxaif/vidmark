package io.vidmark.shared.domain;

/**
 * Ordered account-deletion steps. Lower order runs first.
 */
public enum UserDeletionStep {
    HOVIE(10),
    AI(20),
    TRANSLATE(30),
    MATERIALS(40),
    VIDEOS(50),
    PREFERENCES(60),
    USAGE(70),
    USERS(80),
    IDENTITY(90);

    private final int order;

    UserDeletionStep(int order) {
        this.order = order;
    }

    public int order() {
        return order;
    }
}
