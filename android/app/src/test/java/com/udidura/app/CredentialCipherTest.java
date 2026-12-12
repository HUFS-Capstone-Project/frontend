package com.udidura.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertThrows;

import java.security.GeneralSecurityException;
import java.util.Arrays;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import org.junit.Before;
import org.junit.Test;

public class CredentialCipherTest {
    private SecretKey key;
    private CredentialCipher.Sealed sealed;

    @Before
    public void prepare() throws GeneralSecurityException {
        KeyGenerator generator = KeyGenerator.getInstance("AES");
        generator.init(256);
        key = generator.generateKey();
        sealed = CredentialCipher.encrypt(key, "refresh", "sample");
    }

    @Test
    public void restoresValueAndUsesNewIvForEveryWrite() throws GeneralSecurityException {
        assertEquals("sample", CredentialCipher.decrypt(key, "refresh", sealed.iv, sealed.ciphertext));
        CredentialCipher.Sealed next = CredentialCipher.encrypt(key, "refresh", "sample");
        assertFalse(Arrays.equals(sealed.iv, next.iv));
    }

    @Test
    public void rejectsWrongField() {
        assertThrows(GeneralSecurityException.class,
                () -> CredentialCipher.decrypt(key, "verifier", sealed.iv, sealed.ciphertext));
    }

    @Test
    public void rejectsModifiedData() {
        sealed.ciphertext[0] ^= 1;
        assertThrows(GeneralSecurityException.class,
                () -> CredentialCipher.decrypt(key, "refresh", sealed.iv, sealed.ciphertext));
    }
}
