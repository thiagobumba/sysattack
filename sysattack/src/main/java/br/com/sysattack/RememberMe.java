package br.com.sysattack;

import java.security.SecureRandom;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.Base64;
import java.util.Map;
import javax.servlet.http.Cookie;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpServletResponse;

/**
 * Login persistente ("manter conectado"): um cookie HttpOnly com um token aleatório de 256 bits.
 * O banco guarda só o SHA-256 do token (tabela login_tokens), então quem lê o banco não consegue entrar.
 * Quando a sessão do servidor some (inatividade, reinício do Tomcat, troca do WAR), o token recria a sessão.
 * Validade deslizante: cada uso renova o prazo de DAYS dias.
 */
final class RememberMe {
    static final String COOKIE = "SA_LOGIN";
    static final int DAYS = 30;
    private static final SecureRandom RND = new SecureRandom();

    private RememberMe() {}

    /** Cria um token para o usuário e grava o cookie na resposta. */
    static void issue(HttpServletRequest req, HttpServletResponse resp, long userId) throws SQLException {
        byte[] b = new byte[32];
        RND.nextBytes(b);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(b);
        Db.update("DELETE FROM login_tokens WHERE expires_at < CURRENT_TIMESTAMP");
        Db.update("INSERT INTO login_tokens(user_id, token_hash, expires_at) VALUES(?,?,?)",
                userId, Auth.sha256(token), Timestamp.valueOf(LocalDateTime.now().plusDays(DAYS)));
        setCookie(req, resp, token, DAYS * 86400);
    }

    /** Id do usuário dono do token do cookie (válido e não expirado), renovando o prazo; ou null. */
    static Long consume(HttpServletRequest req) throws SQLException {
        String token = read(req);
        if (token == null) return null;
        String hash = Auth.sha256(token);
        Map<String, Object> r = Db.one("SELECT user_id FROM login_tokens WHERE token_hash = ? AND expires_at > CURRENT_TIMESTAMP", hash);
        if (r == null) return null;
        Db.update("UPDATE login_tokens SET expires_at = ?, last_used = CURRENT_TIMESTAMP WHERE token_hash = ?",
                Timestamp.valueOf(LocalDateTime.now().plusDays(DAYS)), hash);
        return ((Number) r.get("user_id")).longValue();
    }

    /** Apaga o token deste navegador (logout) e o cookie. */
    static void revokeCurrent(HttpServletRequest req, HttpServletResponse resp) throws SQLException {
        String token = read(req);
        if (token != null) Db.update("DELETE FROM login_tokens WHERE token_hash = ?", Auth.sha256(token));
        setCookie(req, resp, "", 0);
    }

    /** Desconecta os outros aparelhos do usuário (troca de senha, 2FA): mantém só o token deste navegador, se houver. */
    static void revokeOthers(HttpServletRequest req, long userId) throws SQLException {
        String token = read(req);
        Db.update("DELETE FROM login_tokens WHERE user_id = ? AND token_hash <> ?", userId, token == null ? "" : Auth.sha256(token));
    }

    /** Desconecta todos os aparelhos do usuário (ação do administrador). */
    static void revokeAll(long userId) throws SQLException {
        Db.update("DELETE FROM login_tokens WHERE user_id = ?", userId);
    }

    private static String read(HttpServletRequest req) {
        Cookie[] cs = req.getCookies();
        if (cs == null) return null;
        for (Cookie c : cs) {
            if (COOKIE.equals(c.getName()) && c.getValue() != null && c.getValue().matches("[A-Za-z0-9_-]{40,60}")) return c.getValue();
        }
        return null;
    }

    private static void setCookie(HttpServletRequest req, HttpServletResponse resp, String value, int maxAge) {
        String path = req.getContextPath().isEmpty() ? "/" : req.getContextPath();
        resp.addHeader("Set-Cookie", COOKIE + "=" + value + "; Max-Age=" + maxAge + "; Path=" + path
                + "; HttpOnly; SameSite=Lax" + (req.isSecure() ? "; Secure" : ""));
    }
}
