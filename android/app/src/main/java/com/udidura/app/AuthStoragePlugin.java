package com.udidura.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;

@CapacitorPlugin(name = "AuthStorage")
public class AuthStoragePlugin extends Plugin {
    private static final String ALIAS = "udidura.auth.v1";

    private SharedPreferences storage() {
        return getContext().getSharedPreferences("AuthStorage", Context.MODE_PRIVATE);
    }

    private SecretKey key() throws GeneralSecurityException, IOException {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(ALIAS)) return (SecretKey) store.getKey(ALIAS, null);
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256).build());
        return generator.generateKey();
    }

    private String field(PluginCall call) {
        String name = call.getString("key");
        if (!"refresh".equals(name) && !"verifier".equals(name)) throw new IllegalArgumentException();
        return name;
    }

    @PluginMethod
    public void set(PluginCall call) {
        try {
            String name = field(call);
            String value = call.getString("value");
            SharedPreferences.Editor editor = storage().edit();
            if (value == null) {
                editor.remove(name);
            } else {
                CredentialCipher.Sealed sealed = CredentialCipher.encrypt(key(), name, value);
                editor.putString(name, Base64.encodeToString(sealed.iv, Base64.NO_WRAP)
                        + "." + Base64.encodeToString(sealed.ciphertext, Base64.NO_WRAP));
            }
            if (!editor.commit()) throw new IOException();
            call.resolve();
        } catch (GeneralSecurityException | IOException | RuntimeException error) {
            call.reject("Cannot update protected credentials");
        }
    }

    @PluginMethod
    public void get(PluginCall call) {
        try {
            String name = field(call);
            String data = storage().getString(name, null);
            JSObject result = new JSObject();
            if (data != null) {
                int separator = data.indexOf('.');
                byte[] iv = Base64.decode(data.substring(0, separator), Base64.NO_WRAP);
                byte[] encrypted = Base64.decode(data.substring(separator + 1), Base64.NO_WRAP);
                result.put("value", CredentialCipher.decrypt(key(), name, iv, encrypted));
            }
            call.resolve(result);
        } catch (GeneralSecurityException | IOException | RuntimeException error) {
            call.reject("Cannot read protected credentials");
        }
    }
}
