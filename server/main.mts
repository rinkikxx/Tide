import { fieldError } from "../src/validation.ts";
import express, { type Request, type ErrorRequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import { parseCookie } from "cookie";
import { randomBytes, scrypt, timingSafeEqual, createHash } from "node:crypto";
import { query, disconnect } from "./database.mts";

type Account = { id: string; email: string; first_name: string | null; last_name: string | null; phone: string | null };
const fields = "id, email, first_name, last_name, phone";
const app = express();
const port = Number(process.env.PORT ?? 3000);
const hosts = ["localhost", "127.0.0.1"];
const origins = hosts.flatMap(host => [port, 5500].map(p => `http://${host}:${p}`));

app.disable("x-powered-by");
app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    const origin = req.get("origin");
    if (origin && !origins.includes(origin)) return res.status(403).json({ error: "Действие с этого адреса запрещено." });
    if (origin) {
        res.set("Access-Control-Allow-Origin", origin);
        res.set("Access-Control-Allow-Credentials", "true");
        res.set("Access-Control-Allow-Headers", "Content-Type");
        res.set("Access-Control-Allow-Methods", "GET, POST");
        res.vary("Origin");
    }
    if (req.method === "OPTIONS") return res.sendStatus(204);
    if (req.method === "POST" && !req.is("application/json")) return res.status(415).json({ error: "Ожидались данные в формате JSON." });
    next();
}, express.json({ limit: "4kb" }));

const inputs: Record<string, string[]> = {
    "/register": ["email", "password"],
    "/login": ["email", "password"],
    "/profile": ["first_name", "last_name", "phone"],
    "/draft": ["title"]
};

app.use("/api", (req, res, next) => {
    if (req.method !== "POST") return next();
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
        return res.status(400).json({ error: "Проверьте формат отправленных данных." });
    }
    for (const field of inputs[req.path.toLowerCase().replace(/\/$/, "")] ?? []) {
        if (field === "phone" && req.body.phone === undefined) continue;
        const error = fieldError(field, req.body[field]);
        if (error) return res.status(400).json({ field, error });
    }
    next();
});

function derive(password: string, salt: string): Promise<Buffer> {
    return new Promise((resolve, reject) => {
        scrypt(password, salt, 64, { N: 131072, maxmem: 160 * 1024 ** 2 }, (error, key) => {
            if (error) reject(error);
            else resolve(key);
        });
    });
}

const digest = (token: string) => createHash("sha256").update(token).digest("hex");
const session = (req: Request) => digest(parseCookie(req.headers.cookie ?? "").tide_session ?? "");
const limit = rateLimit({
    windowMs: 600_000, limit: 20, skipSuccessfulRequests: true,
    message: { error: "Слишком много попыток. Попробуйте через 10 минут." }
});

app.post(["/api/register", "/api/login"], limit, async (req, res) => {
    const { email: address, password } = req.body;
    const email = address.trim().toLowerCase();
    let account: Account;
    if (req.path === "/api/register") {
        const salt = randomBytes(16).toString("hex");
        const hash = (await derive(password, salt)).toString("hex");
        const created = await query<Account>(`INSERT INTO tide_private.accounts (email, password_hash)
            VALUES ($1, $2) ON CONFLICT (email) DO NOTHING RETURNING ${fields}`, [email, salt + ":" + hash]);
        if (!created) return res.status(409).json({ field: "email", error: "Эта почта уже зарегистрирована. Войдите в аккаунт." });
        account = created;
    } else {
        const found = await query<Account & { password_hash: string }>(
            `SELECT ${fields}, password_hash FROM tide_private.accounts WHERE email = $1`, [email]);
        const [salt, hash] = found?.password_hash.split(":") ?? ["missing", ""];
        const key = await derive(password, salt);
        if (!found || !timingSafeEqual(key, Buffer.from(hash, "hex"))) {
            return res.status(401).json({ error: "Неверная почта или пароль." });
        }
        const { password_hash, ...profile } = found;
        account = profile;
    }
    const token = randomBytes(32).toString("hex");
    await query("DELETE FROM tide_private.sessions WHERE expires_at <= now() OR token_hash = $1", [session(req)]);
    await query("INSERT INTO tide_private.sessions (token_hash, account_id) VALUES ($1, $2)", [digest(token), account.id]);
    res.cookie("tide_session", token, { httpOnly: true, sameSite: "lax", maxAge: 604800000, path: "/api" });
    res.json(account);
});

app.get("/api/session", async (req, res) => {
    const account = await query<Account>(`SELECT ${fields} FROM tide_private.accounts
        JOIN tide_private.sessions ON account_id = id WHERE token_hash = $1 AND expires_at > now()`, [session(req)]);
    res.json(account ?? null);
});

app.post("/api/profile", async (req, res) => {
    const { first_name, last_name, phone = "" } = req.body;
    const account = await query<Account>(`UPDATE tide_private.accounts SET first_name=$1, last_name=$2, phone=NULLIF($3,'')
        WHERE id=(SELECT account_id FROM tide_private.sessions WHERE token_hash=$4 AND expires_at>now())
        RETURNING ${fields}`, [first_name.trim(), last_name.trim(), phone.trim(), session(req)]);
    if (!account) return res.status(401).json({ error: "Сеанс истёк. Войдите снова." });
    res.json(account);
});

app.post("/api/logout", async (req, res) => {
    await query("DELETE FROM tide_private.sessions WHERE token_hash=$1", [session(req)]);
    res.clearCookie("tide_session", { path: "/api" }).json(null);
});

const owner = "(SELECT account_id FROM tide_private.sessions WHERE token_hash=$1 AND expires_at>now())";
const dashboard = `SELECT trial_until,
    COALESCE((SELECT json_agg(d ORDER BY d.created_at DESC) FROM tide_private.drafts d
        WHERE d.owner_id = accounts.id), '[]') AS drafts
    FROM tide_private.accounts WHERE id = ${owner}`;

app.get("/api/dashboard", async (req, res) => {
    const data = await query(dashboard, [session(req)]);
    if (!data) return res.status(401).json({ error: "Войдите снова." });
    res.json(data);
});

app.post("/api/trial", async (req, res) => {
    const result = await query(`UPDATE tide_private.accounts SET trial_until =
        COALESCE(trial_until, now() + interval '30 days') WHERE id = ${owner} RETURNING trial_until`, [session(req)]);
    if (!result) return res.status(401).json({ error: "Войдите снова." });
    res.json(result);
});

app.post("/api/draft", async (req, res) => {
    const { id, title } = req.body;
    if (typeof id !== "string") {
        return res.status(400).json({ error: "Не удалось определить черновик. Обновите страницу." });
    }
    const result = id
        ? await query(`UPDATE tide_private.drafts SET title=$2 WHERE owner_id=${owner}
            AND id::text=$3 RETURNING id, title`, [session(req), title.trim(), id])
        : await query(`INSERT INTO tide_private.drafts (owner_id, title)
            SELECT id, $2 FROM tide_private.accounts WHERE id=${owner} RETURNING id, title`, [session(req), title.trim()]);
    if (!result) {
        const active = await query(`SELECT id FROM tide_private.accounts WHERE id=${owner}`, [session(req)]);
        if (!active) return res.status(401).json({ error: "Сеанс истёк. Войдите снова." });
        return res.status(404).json({ error: "Черновик не найден или недоступен. Обновите список сайтов." });
    }
    res.json(result);
});

const handleError: ErrorRequestHandler = (error, req, res, next) => {
    console.error(error.code ?? error.name);
    const status = error.status ?? 500;
    const message = status === 413 ? "Слишком большой объём данных." :
        status === 400 ? "Некорректный формат данных." :
        req.method === "GET" ? "Не удалось загрузить данные. Обновите страницу." :
        "Не удалось выполнить действие. Повторите попытку позже.";
    res.status(status).json({ error: message });
};
app.use(handleError);
for (const folder of ["css", "js", "assets"]) app.use("/" + folder, express.static(folder));
app.get(["/", "/index.html"], (req, res) => res.sendFile("index.html", { root: process.cwd() }));
app.get("/account.html", (req, res) => res.sendFile("account.html", { root: process.cwd() }));
const server = app.listen(port, "127.0.0.1", () => console.log(`ТАЙД http://127.0.0.1:${port}`));
for (const signal of ["SIGINT", "SIGTERM"]) {
    process.once(signal, () => server.close(() => void disconnect()));
}
