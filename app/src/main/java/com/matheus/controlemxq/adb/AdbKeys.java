package com.matheus.controlemxq.adb;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.math.BigInteger;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.Charset;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.interfaces.RSAPublicKey;
import java.security.spec.PKCS8EncodedKeySpec;
import java.security.spec.RSAKeyGenParameterSpec;
import java.security.spec.X509EncodedKeySpec;

import javax.crypto.Cipher;

/**
 * Par de chaves RSA usado para se autenticar no adbd da TV box.
 * Fica salvo no app: depois que a TV aceita ("Sempre permitir"), ela não pergunta de novo.
 * Java puro (sem classes do Android) para poder ser testado em qualquer JVM.
 */
public final class AdbKeys {
    private static final int KEY_BITS = 2048;
    private static final int WORDS = KEY_BITS / 32;
    private static final Charset UTF8 = Charset.forName("UTF-8");

    /** DigestInfo de SHA-1: o adbd trata o token de 20 bytes como um hash SHA-1. */
    private static final byte[] SHA1_DIGEST_INFO = {
            0x30, 0x21, 0x30, 0x09, 0x06, 0x05, 0x2b, 0x0e, 0x03, 0x02,
            0x1a, 0x05, 0x00, 0x04, 0x14
    };

    private final KeyPair pair;
    private final String name;

    private AdbKeys(KeyPair pair, String name) {
        this.pair = pair;
        this.name = name;
    }

    public static AdbKeys loadOrCreate(File dir, String name) throws IOException, GeneralSecurityException {
        File priv = new File(dir, "adbkey.pk8");
        File pub = new File(dir, "adbkey.x509");
        KeyFactory kf = KeyFactory.getInstance("RSA");
        if (priv.exists() && pub.exists()) {
            try {
                PrivateKey pk = kf.generatePrivate(new PKCS8EncodedKeySpec(readAll(priv)));
                PublicKey pu = kf.generatePublic(new X509EncodedKeySpec(readAll(pub)));
                return new AdbKeys(new KeyPair(pu, pk), name);
            } catch (Exception ignored) {
                // arquivo corrompido: gera um par novo
            }
        }
        KeyPairGenerator g = KeyPairGenerator.getInstance("RSA");
        g.initialize(new RSAKeyGenParameterSpec(KEY_BITS, RSAKeyGenParameterSpec.F4));
        KeyPair kp = g.generateKeyPair();
        writeAll(priv, kp.getPrivate().getEncoded());
        writeAll(pub, kp.getPublic().getEncoded());
        return new AdbKeys(kp, name);
    }

    /** Assina o token de 20 bytes enviado pelo adbd (PKCS#1 v1.5 com SHA-1, montado à mão). */
    public byte[] sign(byte[] token) throws GeneralSecurityException {
        int k = KEY_BITS / 8;
        int tLen = SHA1_DIGEST_INFO.length + token.length;
        byte[] block = new byte[k];
        block[0] = 0x00;
        block[1] = 0x01;
        for (int i = 2; i < k - tLen - 1; i++) block[i] = (byte) 0xff;
        block[k - tLen - 1] = 0x00;
        System.arraycopy(SHA1_DIGEST_INFO, 0, block, k - tLen, SHA1_DIGEST_INFO.length);
        System.arraycopy(token, 0, block, k - token.length, token.length);
        Cipher c = Cipher.getInstance("RSA/ECB/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, pair.getPrivate());
        return c.doFinal(block);
    }

    /** Chave pública no formato do adbd (struct RSAPublicKey em base64 + nome), terminada em \0. */
    public byte[] publicKeyPayload() {
        RSAPublicKey pk = (RSAPublicKey) pair.getPublic();
        BigInteger n = pk.getModulus();
        BigInteger r32 = BigInteger.ONE.shiftLeft(32);
        BigInteger n0inv = r32.subtract(n.mod(r32).modInverse(r32)); // -1/n[0] mod 2^32
        BigInteger rr = BigInteger.ONE.shiftLeft(KEY_BITS).modPow(BigInteger.valueOf(2), n);

        ByteBuffer b = ByteBuffer.allocate(4 + 4 + WORDS * 4 * 2 + 4).order(ByteOrder.LITTLE_ENDIAN);
        b.putInt(WORDS);
        b.putInt(n0inv.intValue());
        putWords(b, n);
        putWords(b, rr);
        b.putInt(pk.getPublicExponent().intValue());

        byte[] text = (base64(b.array()) + " " + name).getBytes(UTF8);
        byte[] out = new byte[text.length + 1];
        System.arraycopy(text, 0, out, 0, text.length);
        return out;
    }

    private static void putWords(ByteBuffer b, BigInteger x) {
        for (int i = 0; i < WORDS; i++) b.putInt(x.shiftRight(32 * i).intValue());
    }

    private static final char[] B64 =
            "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/".toCharArray();

    static String base64(byte[] d) {
        StringBuilder sb = new StringBuilder((d.length + 2) / 3 * 4);
        for (int i = 0; i < d.length; i += 3) {
            int b0 = d[i] & 0xff;
            int b1 = i + 1 < d.length ? d[i + 1] & 0xff : 0;
            int b2 = i + 2 < d.length ? d[i + 2] & 0xff : 0;
            sb.append(B64[b0 >> 2]);
            sb.append(B64[((b0 & 3) << 4) | (b1 >> 4)]);
            sb.append(i + 1 < d.length ? B64[((b1 & 15) << 2) | (b2 >> 6)] : '=');
            sb.append(i + 2 < d.length ? B64[b2 & 63] : '=');
        }
        return sb.toString();
    }

    private static byte[] readAll(File f) throws IOException {
        InputStream in = new FileInputStream(f);
        try {
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            int r;
            while ((r = in.read(buf)) > 0) bo.write(buf, 0, r);
            return bo.toByteArray();
        } finally {
            in.close();
        }
    }

    private static void writeAll(File f, byte[] data) throws IOException {
        OutputStream out = new FileOutputStream(f);
        try {
            out.write(data);
        } finally {
            out.close();
        }
    }
}
