package io.vidmark.integrations.api;

public interface MailSenderPort {

    void send(String to, String subject, String textBody);
}
