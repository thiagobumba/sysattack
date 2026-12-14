package br.com.sysattack;

import com.google.gson.Gson;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

import java.util.Map;

/**
 * Monta o relatório do projeto Spot no mesmo modelo dos Status Reports importados (cartões, seções e tabelas),
 * a partir dos dados do sistema. O texto de destaque pode vir da IA (opcional); sem IA é montado só com os números.
 */
final class SpotModelReport {
    private SpotModelReport() { }

    private static final Gson GSON = new Gson();

    private static String s(JsonObject o, String k) {
        JsonElement e = o == null ? null : o.get(k);
        return e == null || e.isJsonNull() ? "" : e.getAsString();
    }

    private static double d(JsonObject o, String k) {
        JsonElement e = o == null ? null : o.get(k);
        return e == null || e.isJsonNull() ? 0 : e.getAsDouble();
    }

    private static JsonArray a(JsonObject o, String k) {
        JsonElement e = o.get(k);
        return e != null && e.isJsonArray() ? e.getAsJsonArray() : new JsonArray();
    }

    private static String label(Map<String, String[]> map, String key) {
        String[] v = map.get(key);
        return v != null ? v[0] : key;
    }

    private static JsonObject kpi(String n, String l, String c) {
        JsonObject o = new JsonObject();
        o.addProperty("n", n);
        o.addProperty("l", l);
        o.addProperty("c", c);
        return o;
    }

    private static JsonObject item(String t, String detail) {
        JsonObject o = new JsonObject();
        o.addProperty("t", t);
        o.addProperty("d", detail);
        return o;
    }

    private static JsonObject section(String kind, String title, String head, boolean red, JsonArray items) {
        JsonObject o = new JsonObject();
        o.addProperty("kind", kind);
        o.addProperty("title", title);
        o.addProperty("head", head);
        o.addProperty("red", red);
        o.addProperty("col2", false);
        while (items.size() > 60) items.remove(items.size() - 1); // limite do importador
        o.add("items", items);
        return o;
    }

    private static JsonObject action(String text, String who, String status, String note) {
        JsonObject o = new JsonObject();
        o.addProperty("a", text);
        o.addProperty("r", who);
        o.addProperty("s", status);
        o.addProperty("t", note);
        return o;
    }

    /** {@code narr} é o texto da IA (destaques/alertas/demandas), ou {@code null} para montar só com os dados. */
    static JsonObject build(Map<String, Object> snapshot, String title, JsonObject narr) {
        JsonObject snap = JsonParser.parseString(GSON.toJson(snapshot)).getAsJsonObject();
        JsonObject proj = snap.getAsJsonObject("project"), kp = snap.getAsJsonObject("kpi");
        JsonObject out = new JsonObject();
        String ref = SpotReportHtml.date(s(snap, "ref_date"));
        out.addProperty("titulo", title);
        out.addProperty("meta", "Status de " + ref + (s(proj, "name").isEmpty() ? "" : " · " + s(proj, "name"))
                + (s(proj, "client").isEmpty() ? "" : " · " + s(proj, "client")));

        double contracted = d(kp, "contracted"), consumed = d(kp, "consumed"), balance = d(kp, "balance");
        String hours = SpotReportHtml.hrs(consumed) + "h usadas de " + SpotReportHtml.hrs(contracted) + "h; saldo de " + SpotReportHtml.hrs(balance) + "h.";
        String highlights = narr == null ? "" : s(narr, "destaques");
        out.addProperty("destaques", highlights.isEmpty() ? hours : highlights);

        JsonArray demands = a(snap, "demands"), pend = a(snap, "pendencies"), acts = a(snap, "actions");
        int open = 0;
        for (JsonElement e : demands) if (!"CONCLUIDA".equals(s(e.getAsJsonObject(), "status"))) open++;
        JsonObject health = snap.has("health") && snap.get("health").isJsonObject() ? snap.getAsJsonObject("health") : null;
        String level = s(health, "level");
        JsonArray kpis = new JsonArray();
        kpis.add(kpi(SpotReportHtml.hrs(consumed) + "h", "Usadas de " + SpotReportHtml.hrs(contracted) + "h (saldo " + SpotReportHtml.hrs(balance) + "h)", balance < 0 ? "r" : "g"));
        kpis.add(kpi(String.valueOf(open), open == 1 ? "Demanda em aberto" : "Demandas em aberto", "n"));
        kpis.add(kpi(String.valueOf(pend.size()), pend.size() == 1 ? "Pendência aberta" : "Pendências abertas", pend.size() == 0 ? "g" : "r"));
        if (health != null && !s(health, "label").isEmpty()) kpis.add(kpi(s(health, "label"), "Situação do prazo", "VERDE".equals(level) ? "g" : "VERMELHO".equals(level) ? "r" : "a"));
        out.add("kpis", kpis);

        JsonArray secs = new JsonArray();
        JsonArray byItem = new JsonArray();
        for (JsonElement e : a(snap, "by_item")) {
            JsonObject r = e.getAsJsonObject();
            byItem.add(item(s(r, "label"), SpotReportHtml.hrs(d(r, "hours"))));
        }
        if (byItem.size() > 0) secs.add(section("hours", "Consumo de horas", "Demanda / atividade", false, byItem));

        JsonObject narrDem = new JsonObject();
        if (narr != null && narr.has("demandas") && narr.get("demandas").isJsonArray())
            for (JsonElement e : narr.getAsJsonArray("demandas")) narrDem.addProperty(s(e.getAsJsonObject(), "id"), s(e.getAsJsonObject(), "resumo"));
        JsonArray dl = new JsonArray();
        for (JsonElement e : demands) {
            JsonObject r = e.getAsJsonObject();
            String detail = narrDem.has(s(r, "id")) ? s(narrDem, s(r, "id")) : s(r, "next_step");
            String st = label(SpotReportHtml.DEMAND_STATUS, s(r, "status"));
            dl.add(item(s(r, "name"), st + (detail.isEmpty() ? "" : " — " + detail)));
        }
        if (dl.size() > 0) secs.add(section("list", "Demandas", "", false, dl));

        JsonArray ar = new JsonArray();
        for (JsonElement e : acts) {
            JsonObject r = e.getAsJsonObject();
            ar.add(action(s(r, "description"), s(r, "responsible"), label(SpotReportHtml.ACTION_STATUS, s(r, "status")), s(r, "note")));
        }
        if (ar.size() > 0) {
            out.add("acoes", ar);
            secs.add(section("acoes", "Próximas ações", "", false, new JsonArray()));
        }

        JsonArray pl = new JsonArray();
        for (JsonElement e : pend) {
            JsonObject r = e.getAsJsonObject();
            String who = s(r, "responsible"), note = s(r, "note");
            pl.add(item(s(r, "description"), (who.isEmpty() ? "" : who) + (who.isEmpty() || note.isEmpty() ? "" : " — ") + note));
        }
        if (narr != null && narr.has("alertas") && narr.get("alertas").isJsonArray())
            for (JsonElement e : narr.getAsJsonArray("alertas")) pl.add(item(e.getAsString(), ""));
        if (pl.size() > 0) secs.add(section("list", "Pendências e pontos de atenção", "", true, pl));

        out.add("sections", secs);
        out.addProperty("rodape", "Gerado pelo SysAttack · período " + s(snap, "period_label"));
        return out;
    }
}
