package br.com.sysattack;

import br.com.sysattack.ApiServlet.ApiException;
import com.google.gson.Gson;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpServletResponse;

import java.sql.SQLException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.logging.Logger;

/**
 * "Status Project": relatório do estado atual de um projeto (saúde, progresso, prazo, custo, marcos e tarefas),
 * guardado como retrato do dia, com prévia em HTML, impressão em PDF e envio por e-mail.
 * Usa o mesmo layout do Status Report importado ({@link ImportedReportHtml}).
 *
 * Rotas: GET status-reports?project=ID · POST status-reports · GET/DELETE status-reports/{id} · GET .../html · POST .../send
 */
final class ProjectReportService {
    private ProjectReportService() { }

    private static final Gson GSON = new Gson();
    private static final Logger LOG = Logger.getLogger(ProjectReportService.class.getName());
    private static final Locale PT = Locale.forLanguageTag("pt-BR");

    static Object handle(String m, List<String> s, HttpServletRequest req, HttpServletResponse resp, Map<String, Object> user) throws Exception {
        if (s.size() == 1) {
            if (m.equals("GET")) return list(projectParam(req));
            if (m.equals("POST")) return generate(ApiServlet.body(req), user);
        } else if (s.size() >= 2) {
            long id = Long.parseLong(s.get(1));
            Map<String, Object> r = row(id);
            if (s.size() == 2) {
                if (m.equals("GET")) { r.remove("snapshot"); return r; }
                if (m.equals("DELETE")) { Db.update("DELETE FROM project_reports WHERE id = ?", id); return Map.of("ok", true); }
            } else if (s.size() == 3 && s.get(2).equals("html") && m.equals("GET")) {
                resp.setContentType("text/html; charset=UTF-8");
                resp.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src data:");
                resp.getWriter().write(render(r, false));
                return ApiServlet.FILE_SENT;
            } else if (s.size() == 3 && s.get(2).equals("send") && m.equals("POST")) {
                return send(r, ApiServlet.body(req), user);
            }
        }
        throw new ApiException(405, "Operação não suportada.");
    }

    private static long projectParam(HttpServletRequest req) {
        try { return Long.parseLong(req.getParameter("project")); } catch (RuntimeException e) { throw new ApiException(400, "Informe o projeto."); }
    }

    private static List<Map<String, Object>> list(long projectId) throws SQLException {
        return Db.query("SELECT id, project_id, title, ref_date, created_by, created_at, sent_at, sent_to, sent_by"
                + " FROM project_reports WHERE project_id = ? ORDER BY id DESC", projectId);
    }

    private static Map<String, Object> row(long id) throws SQLException {
        Map<String, Object> r = Db.one("SELECT * FROM project_reports WHERE id = ?", id);
        if (r == null) throw new ApiException(404, "Relatório não encontrado.");
        return r;
    }

    private static Object generate(JsonObject b, Map<String, Object> user) throws SQLException {
        long projectId = b.has("project_id") && !b.get("project_id").isJsonNull() ? b.get("project_id").getAsLong() : 0;
        Map<String, Object> p = ApiServlet.projectView(projectId);
        String title = ApiServlet.str(b, "title", "Título", 200, false);
        if (title.isEmpty()) title = "Status Project · " + p.get("name");
        LocalDate today = LocalDate.now();
        JsonObject data = ImportedReportHtml.normalize(build(p, title, today));
        String json = GSON.toJson(data);
        long id = Db.insert("INSERT INTO project_reports(project_id,title,ref_date,snapshot,created_by) VALUES(?,?,?,?,?)",
                projectId, title, today, json, user.get("name"));
        Map<String, Object> r = row(id);
        r.remove("snapshot");
        return r;
    }

    private static String render(Map<String, Object> r, boolean email) {
        return ImportedReportHtml.render(JsonParser.parseString((String) r.get("snapshot")).getAsJsonObject(), email);
    }

    // ------------------------------------------------------------------ montagem do relatório
    private static String s(Object o) { return o == null ? "" : String.valueOf(o); }

    private static double num(Object o) { return o instanceof Number ? ((Number) o).doubleValue() : 0; }

    private static String date(Object iso) { return iso == null ? "—" : SpotReportHtml.date(String.valueOf(iso)); }

    private static String money(double v) { return String.format(PT, "R$ %,.2f", v); }

    private static JsonObject kpi(String n, String l, String c) {
        JsonObject o = new JsonObject();
        o.addProperty("n", n);
        o.addProperty("l", l);
        o.addProperty("c", c);
        return o;
    }

    private static JsonObject item(String t, String d) {
        JsonObject o = new JsonObject();
        o.addProperty("t", t);
        o.addProperty("d", d);
        return o;
    }

    private static JsonObject section(String title, boolean red, boolean col2, JsonArray items) {
        JsonObject o = new JsonObject();
        o.addProperty("kind", "list");
        o.addProperty("title", title);
        o.addProperty("head", "");
        o.addProperty("red", red);
        o.addProperty("col2", col2);
        while (items.size() > 60) items.remove(items.size() - 1); // limite do formato
        o.add("items", items);
        return o;
    }

    @SuppressWarnings("unchecked")
    static JsonObject build(Map<String, Object> p, String title, LocalDate today) throws SQLException {
        long id = ((Number) p.get("id")).longValue();
        Map<String, Object> health = p.get("health") instanceof Map ? (Map<String, Object>) p.get("health") : Map.of();
        Map<String, Object> evm = p.get("evm") instanceof Map ? (Map<String, Object>) p.get("evm") : Map.of();
        String level = s(health.get("level"));
        String hc = "VERDE".equals(level) || level.startsWith("CONCLUIDO") && !"CONCLUIDO_ESTOURO".equals(level) ? "g" : "VERMELHO".equals(level) || "CONCLUIDO_ESTOURO".equals(level) ? "r" : "a";

        List<Map<String, Object>> tasks = Db.query("SELECT name, responsible, start_date, end_date, progress, status, is_milestone, completed_at FROM tasks"
                + " WHERE project_id = ? AND status <> 'CANCELADA' AND NOT EXISTS (SELECT 1 FROM tasks c WHERE c.parent_id = tasks.id)"
                + " ORDER BY end_date, id", id);
        List<Map<String, Object>> late = new ArrayList<>(), open = new ArrayList<>(), marks = new ArrayList<>();
        for (Map<String, Object> t : tasks) {
            boolean done = "CONCLUIDA".equals(t.get("status"));
            LocalDate end = LocalDate.parse(s(t.get("end_date")).substring(0, 10));
            if (Boolean.TRUE.equals(t.get("is_milestone"))) marks.add(t);
            else if (!done) {
                open.add(t);
                if (end.isBefore(today)) late.add(t);
            }
        }

        JsonObject out = new JsonObject();
        out.addProperty("titulo", title);
        out.addProperty("meta", "Status de " + SpotReportHtml.date(today.toString()) + " · Responsável: " + (s(p.get("owner")).isEmpty() ? "—" : s(p.get("owner")))
                + " · " + date(p.get("start_date")) + " a " + date(p.get("end_date")));
        String scope = s(p.get("scope")).trim();
        out.addProperty("destaques", "Situação: " + statusLabel(s(p.get("status"))) + " · Saúde: " + s(health.get("label")) + " · Progresso: " + p.get("progress") + "%"
                + (late.isEmpty() ? "" : " · " + late.size() + (late.size() == 1 ? " tarefa atrasada" : " tarefas atrasadas"))
                + (scope.isEmpty() ? "" : ".\nEscopo: " + (scope.length() > 400 ? scope.substring(0, 399) + "…" : scope)));

        JsonArray kpis = new JsonArray();
        kpis.add(kpi(p.get("progress") + "%", "Progresso do projeto", hc));
        kpis.add(kpi(s(health.get("label")).isEmpty() ? "—" : s(health.get("label")), "Saúde do projeto", hc));
        kpis.add(kpi(String.valueOf(open.size()), open.size() == 1 ? "Tarefa em aberto (sem fechar)" : "Tarefas em aberto (sem fechar)", open.isEmpty() ? "g" : "a"));
        kpis.add(kpi(String.valueOf(late.size()), late.size() == 1 ? "Tarefa atrasada" : "Tarefas atrasadas", late.isEmpty() ? "g" : "r"));
        kpis.add(kpi(String.valueOf(tasks.stream().filter(t -> !Boolean.TRUE.equals(t.get("is_milestone")) && "CONCLUIDA".equals(t.get("status"))).count()) + "/"
                + tasks.stream().filter(t -> !Boolean.TRUE.equals(t.get("is_milestone"))).count(), "Tarefas concluídas", "n"));
        long md = marks.stream().filter(x -> "CONCLUIDA".equals(x.get("status"))).count();
        kpis.add(kpi(md + "/" + marks.size(), "Marcos entregues", !marks.isEmpty() && md == marks.size() ? "g" : "n"));
        out.add("kpis", kpis);

        JsonArray secs = new JsonArray();
        JsonArray dims = new JsonArray();
        Object de = health.get("dims");
        if (de instanceof List) for (Object o : (List<Object>) de) {
            Map<String, Object> d = (Map<String, Object>) o;
            if (!"NA".equals(d.get("level"))) dims.add(item(s(d.get("label")), s(d.get("detail"))));
        }
        if (dims.size() > 0) secs.add(section("Saúde do projeto", false, true, dims));

        JsonArray cost = new JsonArray();
        if (num(p.get("budget")) > 0) {
            cost.add(item("Orçamento", money(num(p.get("budget")))));
            if (Boolean.TRUE.equals(evm.get("available"))) {
                cost.add(item("Custo lançado", money(num(evm.get("ac"))) + " (" + Math.round(num(evm.get("ac")) / num(evm.get("bac")) * 100) + "% do orçamento)"));
                cost.add(item("Projeção no término", money(num(evm.get("eac"))) + (num(evm.get("eac")) > num(evm.get("bac")) ? " (acima do orçamento)" : " (dentro do orçamento)")));
            } else cost.add(item("Custo", "Sem custo lançado ou sem tarefas para projetar."));
        } else cost.add(item("Orçamento", "Projeto sem orçamento cadastrado."));
        secs.add(section("Custo", false, true, cost));

        JsonArray openList = new JsonArray();
        for (Map<String, Object> t : open) {
            if (openList.size() >= 59) { openList.add(item("…", "e mais " + (open.size() - 59) + " tarefa(s) em aberto; veja a lista completa no projeto.")); break; }
            boolean overdue = late.contains(t);
            openList.add(item(s(t.get("name")), (s(t.get("responsible")).isEmpty() ? "" : s(t.get("responsible")) + " · ") + "prazo " + date(t.get("end_date"))
                    + (overdue ? " (atrasada)" : "") + " · " + t.get("progress") + "%"));
        }
        if (openList.size() > 0) secs.add(section("Tarefas não concluídas (" + open.size() + ")", !late.isEmpty(), false, openList));

        JsonArray doneMarks = new JsonArray(), nextMarks = new JsonArray();
        for (Map<String, Object> t : marks) {
            boolean done = "CONCLUIDA".equals(t.get("status"));
            boolean overdue = !done && LocalDate.parse(s(t.get("end_date")).substring(0, 10)).isBefore(today);
            if (done) doneMarks.add(item(s(t.get("name")), "entregue em " + date(t.get("completed_at") != null ? t.get("completed_at") : t.get("end_date")) + " (previsto " + date(t.get("end_date")) + ")"));
            else nextMarks.add(item(s(t.get("name")), "previsto para " + date(t.get("end_date")) + (overdue ? " (atrasado)" : "")));
        }
        if (marks.isEmpty()) {
            JsonArray none = new JsonArray();
            none.add(item("Marcos", "Nenhum marco cadastrado neste projeto. Cadastre em Tarefas e marcos (tarefa marcada como marco) para acompanhar as entregas."));
            secs.add(section("Marcos entregues", false, false, none));
        }
        if (doneMarks.size() > 0) secs.add(section("Marcos entregues (" + doneMarks.size() + ")", false, false, doneMarks));
        if (nextMarks.size() > 0) secs.add(section("Marcos a entregar (" + nextMarks.size() + ")", nextMarks.toString().contains("(atrasado)"), false, nextMarks));

        out.add("sections", secs);
        out.addProperty("rodape", "Gerado pelo SysAttack em " + SpotReportHtml.date(today.toString()) + " · retrato do projeto nesta data");
        return out;
    }

    private static String statusLabel(String st) {
        switch (st) {
            case "EM_ANDAMENTO": return "Em andamento";
            case "PLANEJAMENTO": return "Planejamento";
            case "PAUSADO": return "Pausado";
            case "CONCLUIDO": return "Concluído";
            default: return st;
        }
    }

    // ------------------------------------------------------------------ envio por e-mail
    private static Object send(Map<String, Object> r, JsonObject b, Map<String, Object> user) throws SQLException {
        Map<String, Object> p = ApiServlet.projectView(((Number) r.get("project_id")).longValue());
        String to = SpotService.normalizeRecipients(ApiServlet.str(b, "to", "Destinatários", 1000, false));
        if (to.isEmpty()) throw new ApiException(400, "Informe ao menos um destinatário.");
        List<String> toL = List.of(to.split(",\\s*"));
        List<String> ccL = new ArrayList<>(), bccL = new ArrayList<>();
        String cc = SpotService.normalizeRecipients(ApiServlet.str(b, "cc", "CC", 1000, false)), bcc = SpotService.normalizeRecipients(ApiServlet.str(b, "bcc", "CCO", 1000, false));
        if (!cc.isEmpty()) for (String e : cc.split(",\\s*")) if (!toL.contains(e)) ccL.add(e);
        if (!bcc.isEmpty()) for (String e : bcc.split(",\\s*")) if (!toL.contains(e) && !ccL.contains(e)) bccL.add(e);
        boolean delivered;
        try {
            delivered = Mailer.sendHtml(toL, ccL, bccL, "[SysAttack] " + r.get("title") + " · " + p.get("name"), render(r, true), (String) user.get("email"));
        } catch (Mailer.NotConfigured e) {
            throw new ApiException(503, "O envio de e-mail ainda não está configurado. Configure o SMTP (veja o README) ou avise o administrador.");
        } catch (Exception e) {
            LOG.warning("Falha ao enviar o Status Project por e-mail: " + e);
            throw new ApiException(502, "Não foi possível enviar o e-mail agora. Verifique a configuração SMTP e tente novamente.");
        }
        if (delivered) {
            String sentTo = to + (ccL.isEmpty() ? "" : " | CC: " + String.join(", ", ccL)) + (bccL.isEmpty() ? "" : " | CCO: " + String.join(", ", bccL));
            Db.update("UPDATE project_reports SET sent_at = CURRENT_TIMESTAMP, sent_to = ?, sent_by = ? WHERE id = ?",
                    sentTo.length() > 1000 ? sentTo.substring(0, 1000) : sentTo, user.get("name"), r.get("id"));
        }
        return Map.of("ok", true, "delivered", delivered, "to", to);
    }
}
