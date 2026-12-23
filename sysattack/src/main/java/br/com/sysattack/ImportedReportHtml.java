package br.com.sysattack;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import java.util.Locale;

/**
 * Renderiza o Status Report da Fábrica importado de um HTML (mesmo conteúdo e organização do arquivo original).
 * Tabelas e estilos inline, para funcionar no navegador, na impressão/PDF e no corpo de e-mail. Todo texto é escapado.
 */
final class ImportedReportHtml {
    private ImportedReportHtml() {}

    private static final String INK = "#1d1d1b", MUTED = "#6b6b66", LINE = "#e6e4de", YELLOW = "#e8b400", RED = "#b8332f";
    private static final String T0 = " role=\"presentation\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\"";

    /** Caixa compatível com o Outlook: tabela com bgcolor e borda/espaçamento na célula (div com padding é ignorado pelo Word). */
    private static String box(String inner, String leftBar) {
        return "<table" + T0 + " width=\"100%\"><tr>" + (leftBar == null ? "" : "<td width=\"4\" bgcolor=\"" + leftBar + "\" style=\"background-color:" + leftBar + ";font-size:1px\">&nbsp;</td>")
                + "<td bgcolor=\"#ffffff\" style=\"background-color:#ffffff;border:1px solid " + LINE + ";" + (leftBar == null ? "" : "border-left:0;") + "border-radius:10px;padding:16px 18px\">" + inner + "</td></tr></table>";
    }

    private static String gap(int px) {
        return "<table" + T0 + " width=\"100%\"><tr><td height=\"" + px + "\" style=\"height:" + px + "px;font-size:1px;line-height:1px\">&nbsp;</td></tr></table>";
    }
    private static final int[] LIMITS = {1000, 400};

    private static String h(String s) { return SpotReportHtml.h(s); }

    private static String str(JsonObject o, String k) {
        JsonElement e = o == null ? null : o.get(k);
        if (e == null || e.isJsonNull() || !e.isJsonPrimitive()) return "";
        String v = e.getAsString().trim();
        return v.length() > LIMITS[0] ? v.substring(0, LIMITS[0]) : v;
    }

    private static JsonArray arr(JsonObject o, String k) {
        JsonElement e = o == null ? null : o.get(k);
        return e == null || !e.isJsonArray() ? new JsonArray() : e.getAsJsonArray();
    }

    /** Mantém só os campos conhecidos, com limite de tamanho. Devolve o objeto que será gravado. */
    static JsonObject normalize(JsonObject in) {
        JsonObject o = new JsonObject();
        o.addProperty("imported", true);
        for (String k : new String[] {"titulo", "meta", "destaques", "hConsumo", "hChat", "hDec", "hAcoes", "hAnd", "hPrev", "hDefs", "totLbl1", "totLbl2",
                "pillChat", "notaChat", "notaPrev", "rodape"}) {
            o.addProperty(k, str(in, k));
        }
        String[][] shapes = {{"kpis", "n", "l", "c"}, {"consumo", "d", "h"}, {"chat", "d", "h"}, {"acoes", "a", "r", "s", "t"}, {"decisoes", "t", "d"}, {"andamento", "t", "d"}, {"previsao", "t", "d"}, {"defs", "t", "d"}};
        for (String[] sh : shapes) {
            JsonArray src = arr(in, sh[0]), out = new JsonArray();
            if (src.size() > 60) throw new ApiServlet.ApiException(400, "Relatório com linhas demais em “" + sh[0] + "”.");
            for (JsonElement e : src) {
                if (!e.isJsonObject()) continue;
                JsonObject r = new JsonObject();
                for (int i = 1; i < sh.length; i++) r.addProperty(sh[i], str(e.getAsJsonObject(), sh[i]));
                out.add(r);
            }
            o.add(sh[0], out);
        }
        // modelo genérico: seções na ordem do arquivo (lista tema/detalhe ou o marcador da tabela de ações)
        JsonArray secs = arr(in, "sections"), outS = new JsonArray();
        if (secs.size() > 20) throw new ApiServlet.ApiException(400, "Relatório com seções demais.");
        for (JsonElement e : secs) {
            if (!e.isJsonObject()) continue;
            JsonObject sIn = e.getAsJsonObject(), sOut = new JsonObject();
            String kind = str(sIn, "kind");
            sOut.addProperty("kind", kind.equals("acoes") || kind.equals("hours") || kind.equals("crono") ? kind : "list");
            sOut.addProperty("head", str(sIn, "head"));
            sOut.addProperty("title", str(sIn, "title"));
            sOut.addProperty("red", bool(sIn, "red"));
            sOut.addProperty("col2", bool(sIn, "col2"));
            JsonArray items = arr(sIn, "items"), outI = new JsonArray();
            if (items.size() > 60) throw new ApiServlet.ApiException(400, "Relatório com linhas demais em “" + str(sIn, "title") + "”.");
            for (JsonElement it : items) {
                if (!it.isJsonObject()) continue;
                JsonObject x = new JsonObject();
                x.addProperty("t", str(it.getAsJsonObject(), "t"));
                x.addProperty("d", str(it.getAsJsonObject(), "d"));
                outI.add(x);
            }
            sOut.add("items", outI);
            if (kind.equals("crono")) { // cronograma: linhas período x duas frentes, com situação (pílula)
                sOut.addProperty("colA", str(sIn, "colA"));
                sOut.addProperty("colB", str(sIn, "colB"));
                sOut.addProperty("note", str(sIn, "note"));
                JsonArray rowsIn = arr(sIn, "rows"), rowsOut = new JsonArray();
                if (rowsIn.size() > 60) throw new ApiServlet.ApiException(400, "Relatório com linhas demais em “" + str(sIn, "title") + "”.");
                for (JsonElement it : rowsIn) {
                    if (!it.isJsonObject()) continue;
                    JsonObject ri = it.getAsJsonObject(), ro = new JsonObject();
                    for (String k : new String[] {"p", "sa", "ta", "sb", "tb"}) ro.addProperty(k, str(ri, k));
                    ro.addProperty("full", bool(ri, "full"));
                    rowsOut.add(ro);
                }
                sOut.add("rows", rowsOut);
            }
            outS.add(sOut);
        }
        if (outS.size() > 0) o.add("sections", outS);
        return o;
    }

    private static boolean bool(JsonObject o, String k) {
        JsonElement e = o == null ? null : o.get(k);
        return e != null && e.isJsonPrimitive() && e.getAsJsonPrimitive().isBoolean() && e.getAsBoolean();
    }

    private static double num(String s) {
        s = s == null ? "" : s.trim();
        if (s.contains(",")) s = s.replace(".", "").replace(",", ".");
        try { return Double.parseDouble(s); } catch (NumberFormatException e) { return 0; }
    }

    private static String fmt(double v) { return String.format(new Locale("pt", "BR"), "%.1f", v); }

    private static String[] pill(String status) {
        switch (status == null ? "" : status) {
            case "Concluído": case "Em produção": case "Definido": case "Aprovado": case "Validado": case "Assinada": return new String[] {"#2e8b57", "#e6f3ec"};
            case "Parcial": case "Em andamento": case "Confirmado": case "Agendado": return new String[] {"#3b6fd4", "#e8eefb"};
            case "Bloqueado": return new String[] {RED, "#f7e7e6"};
            default: return new String[] {"#b7791f", "#f8efdc"};
        }
    }

    private static String pillHtml(String text, String[] c) {
        return "<table" + T0 + " style=\"display:inline-table\"><tr><td bgcolor=\"" + c[1] + "\" style=\"background-color:" + c[1] + ";font-size:12px;font-weight:bold;padding:2px 10px;border:1px solid " + c[0]
                + ";color:" + c[0] + ";white-space:nowrap;border-radius:10px\">" + h(text) + "</td></tr></table>";
    }

    private static String title(String t, String color) {
        return "<table" + T0 + " width=\"100%\"><tr><td style=\"padding:0 0 12px;font-size:12.5px;font-weight:bold;letter-spacing:1px;text-transform:uppercase;color:" + color + "\">" + h(t) + "</td></tr></table>";
    }

    private static String hoursTable(String head, JsonArray rows, String col, String totalLabel) {
        return hoursTable(head, rows, col, totalLabel, null, "");
    }

    /** Com {@code franquia} (ex.: "40h"), acrescenta a linha de saldo = franquia − total. */
    private static String hoursTable(String head, JsonArray rows, String col, String totalLabel, String franquia, String saldoLabel) {
        double total = 0;
        StringBuilder b = new StringBuilder("<table width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"border-collapse:collapse;font-size:13.5px\"><tr>"
                + "<th align=\"left\" style=\"font-size:13px;color:" + MUTED + ";padding:4px 8px 8px 0;border-bottom:1px solid " + LINE + "\">" + h(col) + "</th>"
                + "<th align=\"right\" style=\"font-size:13px;color:" + MUTED + ";padding:4px 6px 8px 0;border-bottom:1px solid " + LINE + ";width:70px\">Horas</th></tr>");
        for (JsonElement e : rows) {
            JsonObject r = e.getAsJsonObject();
            total += num(str(r, "h"));
            b.append("<tr><td valign=\"top\" style=\"padding:8px 8px 8px 0;border-bottom:1px solid ").append(LINE).append("\">").append(h(str(r, "d")))
                    .append("</td><td valign=\"top\" align=\"right\" style=\"padding:8px 6px 8px 0;border-bottom:1px solid ").append(LINE).append(";white-space:nowrap\">")
                    .append(h(str(r, "h"))).append("</td></tr>");
        }
        b.append("<tr><td style=\"padding:8px 8px 0 0;font-weight:700\">").append(h(totalLabel.isEmpty() ? "Total" : totalLabel))
                .append("</td><td align=\"right\" style=\"padding:8px 6px 0 0;font-weight:700\">").append(fmt(total)).append("</td></tr>");
        double f = franquia == null ? Double.NaN : parseNum(franquia);
        if (!Double.isNaN(f)) {
            b.append("<tr><td style=\"padding:8px 8px 0 0;font-weight:700\">").append(h(saldoLabel.isEmpty() ? "Saldo" : saldoLabel))
                    .append("</td><td align=\"right\" style=\"padding:8px 6px 0 0;font-weight:700\">").append(fmt(f - total)).append("</td></tr>");
        }
        return b.append("</table>").toString();
    }

    private static double parseNum(String t) {
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("\\d+(?:[.,]\\d+)?").matcher(t == null ? "" : t);
        if (!m.find()) return Double.NaN;
        try { return Double.parseDouble(m.group().replace(',', '.')); } catch (NumberFormatException e) { return Double.NaN; }
    }

    private static String list(JsonArray rows) {
        StringBuilder b = new StringBuilder("<ul style=\"margin:0;padding-left:20px\">");
        for (JsonElement e : rows) {
            JsonObject r = e.getAsJsonObject();
            String d = str(r, "d");
            b.append("<li style=\"padding:4px 0\"><b>").append(h(str(r, "t"))).append("</b>").append(d.isEmpty() ? "" : ": " + h(d)).append("</li>");
        }
        return b.append("</ul>").toString();
    }

    private static String twoCols(String left, String right) {
        return "<table" + T0 + " width=\"100%\"><tr><td class=\"col\" width=\"50%\" valign=\"top\" style=\"padding-right:8px\">" + left
                + "</td><td class=\"col\" width=\"50%\" valign=\"top\" style=\"padding-left:8px\">" + right + "</td></tr></table>" + gap(16);
    }

    static String render(JsonObject d) { return render(d, false); }

    static String render(JsonObject d, boolean email) {
        StringBuilder b = new StringBuilder();
        b.append("<!DOCTYPE html><html lang=\"pt-BR\" xmlns:o=\"urn:schemas-microsoft-com:office:office\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">")
                .append("<meta http-equiv=\"X-UA-Compatible\" content=\"IE=edge\"><!--[if gte mso 9]><xml><o:OfficeDocumentSettings><o:AllowPNG/><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml><![endif]-->")
                .append("<title>").append(h(str(d, "titulo"))).append("</title><style>body,table,td,th,p{font-family:'Segoe UI',Arial,Helvetica,sans-serif;color:").append(INK)
                .append("}table{border-collapse:collapse;mso-table-lspace:0;mso-table-rspace:0}@media only screen and (max-width:720px){.kpi,.col{display:block!important;width:100%!important;box-sizing:border-box;padding-left:0!important;padding-right:0!important;padding-bottom:12px!important}table[style*=\"table-layout\"]{table-layout:auto!important}}@media print{*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}</style></head>")
                .append("<body bgcolor=\"#f6f6f4\" style=\"margin:0;background-color:#f6f6f4;font-size:14.5px\"><table").append(T0).append(" width=\"100%\" bgcolor=\"#f6f6f4\"><tr><td align=\"center\" style=\"padding:22px 18px 40px\">")
                .append("<!--[if mso]><table role=\"presentation\" width=\"1000\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\"><tr><td><![endif]-->")
                .append("<table").append(T0).append(" width=\"100%\" style=\"max-width:1000px\"><tr><td>");
        b.append(ReportLogo.header(email, "Status Report", ""));
        b.append("<table").append(T0).append(" width=\"100%\"><tr><td width=\"4\" bgcolor=\"").append(YELLOW).append("\" style=\"background-color:").append(YELLOW).append(";font-size:1px\">&nbsp;</td><td style=\"padding:2px 0 2px 16px\">")
                .append("<table").append(T0).append(" width=\"100%\"><tr><td style=\"font-size:25px;font-weight:bold;line-height:1.25\">").append(h(str(d, "titulo"))).append("</td></tr>")
                .append("<tr><td style=\"padding-top:4px;color:").append(MUTED).append(";font-size:14px\">").append(h(str(d, "meta"))).append("</td></tr>");
        if (!str(d, "destaques").isEmpty()) {
            b.append("<tr><td style=\"color:").append(MUTED).append(";font-size:14px\"><b style=\"color:").append(INK).append("\">Destaques:</b> ").append(h(str(d, "destaques"))).append("</td></tr>");
        }
        b.append("</table></td></tr></table>").append(gap(16));

        JsonArray kpis = arr(d, "kpis");
        if (kpis.size() > 0) {
            b.append("<table").append(T0).append(" width=\"100%\" style=\"table-layout:fixed\"><tr>");
            int i = 0;
            for (JsonElement e : kpis) {
                JsonObject k = e.getAsJsonObject();
                String n = str(k, "n"), c = str(k, "c");
                String color = c.equals("g") ? "#2e8b57" : c.equals("a") ? "#b7791f" : c.equals("r") ? RED : c.equals("n") ? INK
                        : i == 0 ? INK : i == 2 ? (n.matches("^\\s*[-−–].*") ? RED : "#2e8b57") : "#b7791f";
                b.append("<td class=\"kpi\" valign=\"top\" style=\"padding:0 ").append(i == kpis.size() - 1 ? 0 : 7).append("px 0 ").append(i == 0 ? 0 : 7).append("px\">")
                        .append(box("<table" + T0 + " width=\"100%\"><tr><td style=\"font-size:26px;font-weight:bold;line-height:1.2;color:" + color + "\">" + h(n)
                                + "</td></tr><tr><td style=\"padding-top:4px;font-size:12.5px;color:" + MUTED + "\">" + h(str(k, "l")) + "</td></tr></table>", null)).append("</td>");
                i++;
            }
            b.append("</tr></table>").append(gap(16));
        }

        JsonArray sections = arr(d, "sections");
        if (sections.size() > 0 && arr(d, "consumo").size() == 0) return genericBody(b, d, sections);

        String chatNote = "";
        if (!str(d, "pillChat").isEmpty() || !str(d, "notaChat").isEmpty()) {
            chatNote = gap(14) + "<table" + T0 + "><tr>" + (str(d, "pillChat").isEmpty() ? "" : "<td valign=\"middle\" style=\"padding-right:8px\">" + pillHtml(str(d, "pillChat"), pill("Pendente")) + "</td>")
                    + "<td style=\"font-size:14px\">" + h(str(d, "notaChat")) + "</td></tr></table>";
        }
        // modelo novo do Status Report: consumo do mês × decisões do comitê (sem detalhamento do chatbot nem "em andamento")
        boolean novo = arr(d, "decisoes").size() > 0 && arr(d, "chat").size() == 0;
        if (novo) {
            JsonArray kp = arr(d, "kpis");
            String franquia = kp.size() > 0 && kp.get(0).isJsonObject() ? str(kp.get(0).getAsJsonObject(), "n") : "";
            b.append(twoCols(
                    box(title(str(d, "hConsumo"), INK) + hoursTable("", arr(d, "consumo"), "Demanda", str(d, "totLbl1"), franquia, str(d, "totLbl2")), null),
                    box(title(str(d, "hDec"), INK) + list(arr(d, "decisoes")), null)));
        } else {
            b.append(twoCols(
                    box(title(str(d, "hConsumo"), INK) + hoursTable("", arr(d, "consumo"), "Demanda", str(d, "totLbl1")), null),
                    box(title(str(d, "hChat"), INK) + hoursTable("", arr(d, "chat"), "Alteração", str(d, "totLbl2")) + chatNote, null)));
        }

        JsonArray acoes = arr(d, "acoes");
        if (acoes.size() > 0) b.append(box(acoesTable(str(d, "hAcoes"), acoes), null)).append(gap(16));
        appendTail(b, d, novo);
        return close(b, d);
    }

    private static String acoesTable(String head, JsonArray acoes) {
        StringBuilder t = new StringBuilder(title(head, INK))
                .append("<table width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"border-collapse:collapse;font-size:13.5px\"><tr>");
        for (String c : new String[] {"Ação", "Responsável", "Status"}) {
            t.append("<th align=\"left\" style=\"font-size:13px;color:").append(MUTED).append(";padding:4px 8px 8px 0;border-bottom:1px solid ").append(LINE).append("\">").append(c).append("</th>");
        }
        t.append("</tr>");
        for (JsonElement e : acoes) {
            JsonObject r = e.getAsJsonObject();
            String obs = str(r, "t");
            t.append("<tr><td valign=\"top\" style=\"padding:8px 8px 8px 0;border-bottom:1px solid ").append(LINE).append("\">").append(h(str(r, "a")))
                    .append("</td><td valign=\"top\" style=\"padding:8px 8px 8px 0;border-bottom:1px solid ").append(LINE).append("\">").append(h(str(r, "r")))
                    .append("</td><td valign=\"top\" width=\"42%\" style=\"padding:8px 8px 8px 0;border-bottom:1px solid ").append(LINE).append("\"><table").append(T0).append("><tr><td valign=\"top\">")
                    .append(pillHtml(str(r, "s"), pill(str(r, "s")))).append("</td>").append(obs.isEmpty() ? "" : "<td style=\"padding-left:8px;font-size:13.5px\">" + h(obs) + "</td>").append("</tr></table></td></tr>");
        }
        t.append("</table>");
        return t.toString();
    }

    private static String cronoCell(String status, String text) {
        String pill = status.isEmpty() ? "" : pillHtml(status, pill(status));
        if (pill.isEmpty() && text.isEmpty()) return "";
        return "<table" + T0 + "><tr>" + (pill.isEmpty() ? "" : "<td valign=\"top\" style=\"padding-right:6px\">" + pill + "</td>")
                + (text.isEmpty() ? "" : "<td valign=\"top\" style=\"font-size:13.5px\">" + h(text) + "</td>") + "</tr></table>";
    }

    /** Cronograma: período, duas frentes (com situação) e linhas de evento que ocupam as duas colunas. */
    private static String cronoTable(JsonObject s) {
        String a = str(s, "colA").isEmpty() ? "Frente 1" : str(s, "colA"), b2 = str(s, "colB").isEmpty() ? "Frente 2" : str(s, "colB");
        StringBuilder t = new StringBuilder(title(str(s, "title"), INK))
                .append("<table width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"border-collapse:collapse;font-size:13.5px\"><tr>");
        for (String c : new String[] {"Período", a, b2}) {
            t.append("<th align=\"left\" style=\"font-size:13px;color:").append(MUTED).append(";padding:4px 8px 8px 0;border-bottom:1px solid ").append(LINE).append("\">").append(h(c)).append("</th>");
        }
        t.append("</tr>");
        String cell = "valign=\"top\" style=\"padding:8px 8px 8px 0;border-bottom:1px solid " + LINE + "\"";
        for (JsonElement e : arr(s, "rows")) {
            JsonObject r = e.getAsJsonObject();
            boolean full = bool(r, "full");
            t.append("<tr><td ").append(cell).append(" width=\"15%\">").append(h(str(r, "p"))).append("</td>");
            if (full) t.append("<td ").append(cell).append(" colspan=\"2\"><b>").append(h(str(r, "ta"))).append("</b></td>");
            else t.append("<td ").append(cell).append(" width=\"42%\">").append(cronoCell(str(r, "sa"), str(r, "ta"))).append("</td><td ").append(cell).append(">")
                    .append(cronoCell(str(r, "sb"), str(r, "tb"))).append("</td>");
            t.append("</tr>");
        }
        t.append("</table>");
        if (!str(s, "note").isEmpty()) t.append("<p style=\"font-size:12.5px;color:").append(MUTED).append(";margin:12px 0 0\">").append(h(str(s, "note"))).append("</p>");
        return t.toString();
    }

    private static void appendTail(StringBuilder b, JsonObject d, boolean novo) {
        String prevNote = str(d, "notaPrev").isEmpty() ? "" : "<p style=\"font-size:12.5px;color:" + MUTED + ";margin:12px 0 0\">" + h(str(d, "notaPrev")) + "</p>";
        if (novo) {
            b.append(box(title(str(d, "hPrev"), INK) + list(arr(d, "previsao")) + prevNote, null)).append(gap(16));
        } else {
            b.append(twoCols(
                    box(title(str(d, "hAnd"), INK) + list(arr(d, "andamento")), null),
                    box(title(str(d, "hPrev"), INK) + list(arr(d, "previsao")) + prevNote, null)));
        }

        if (arr(d, "defs").size() > 0) {
            b.append(box(title(str(d, "hDefs"), INK) + list(arr(d, "defs")), RED)).append(gap(16));
        }
    }

    /** Modelo genérico: seções na ordem do arquivo; duas seções seguidas marcadas col2 ficam lado a lado. */
    private static String genericBody(StringBuilder b, JsonObject d, JsonArray sections) {
        java.util.List<JsonObject> list = new java.util.ArrayList<>();
        for (JsonElement e : sections) list.add(e.getAsJsonObject());
        for (int i = 0; i < list.size(); i++) {
            JsonObject s = list.get(i);
            JsonObject next = i + 1 < list.size() ? list.get(i + 1) : null;
            if (bool(s, "col2") && next != null && bool(next, "col2")) {
                b.append(twoCols(sectionBox(s, d), sectionBox(next, d)));
                i++;
            } else {
                String box = sectionBox(s, d);
                if (!box.isEmpty()) b.append(box).append(gap(16));
            }
        }
        return close(b, d);
    }

    private static String sectionBox(JsonObject s, JsonObject d) {
        String bar = bool(s, "red") ? RED : null;
        if ("acoes".equals(str(s, "kind"))) {
            JsonArray acoes = arr(d, "acoes");
            return acoes.size() == 0 ? "" : box(acoesTable(str(s, "title"), acoes), bar);
        }
        if ("crono".equals(str(s, "kind"))) return box(cronoTable(s), bar);
        if ("hours".equals(str(s, "kind"))) {
            JsonArray rows = new JsonArray();
            for (JsonElement e : arr(s, "items")) {
                JsonObject x = new JsonObject();
                x.addProperty("d", str(e.getAsJsonObject(), "t"));
                x.addProperty("h", str(e.getAsJsonObject(), "d"));
                rows.add(x);
            }
            String head = str(s, "head");
            return box(title(str(s, "title"), INK) + hoursTable("", rows, head.isEmpty() ? "Demanda" : head, "Total"), bar);
        }
        return box(title(str(s, "title"), INK) + list(arr(s, "items")), bar);
    }

    private static String close(StringBuilder b, JsonObject d) {
        if (!str(d, "rodape").isEmpty()) b.append("<table").append(T0).append(" width=\"100%\"><tr><td style=\"padding:2px 4px;font-size:12.5px;color:").append(MUTED).append("\">").append(h(str(d, "rodape"))).append("</td></tr></table>");
        return b.append("</td></tr></table><!--[if mso]></td></tr></table><![endif]--></td></tr></table></body></html>").toString();
    }
}
