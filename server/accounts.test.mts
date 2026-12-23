import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("Регистрация, профиль, выход и повторный вход после перезапуска", async () => {
    const dir = await mkdtemp(join(tmpdir(), "tide-"));
    const start = async () => {
        const child = spawn(process.execPath, ["server/main.mts"], {
            env: { ...process.env, PORT: "3199", DATABASE_URL: "", TIDE_DATA: dir },
            stdio: ["ignore", "pipe", "inherit"]
        });
        await once(child.stdout, "data", { signal: AbortSignal.timeout(15000) });
        return child;
    };
    let server = await start();
    async function stop() {
        const closed = once(server, "exit");
        server.kill();
        await closed;
    }
    let cookie = "";
    async function call(path: string, body?: object, status = 200) {
        const response = await fetch("http://127.0.0.1:3199/api/" + path, {
            method: body ? "POST" : "GET",
            headers: { cookie, "Content-Type": "application/json", Origin: "http://127.0.0.1:5500" },
            body: JSON.stringify(body)
        });
        assert.equal(response.status, status);
        const header = response.headers.get("set-cookie");
        if (header?.startsWith("tide_session=") && path !== "logout") {
            assert.match(header, /HttpOnly/);
            cookie = header.split(";")[0];
        }
        const data = await response.json();
        assert.ok(!data?.password_hash);
        return data;
    }
    try {
        const user = { email: "test@example.org", password: "example-1234" };
        assert.equal((await call("register", {}, 400)).field, "email");
        assert.equal((await call("register", { ...user, email: "abc@" }, 400)).field, "email");
        assert.equal((await call("register", { ...user, password: "short" }, 400)).field, "password");
        assert.equal((await call("register", user)).email, user.email);
        await call("register", { ...user, email: "TEST@example.org" }, 409);
        const profile = { first_name: "Анна", last_name: "Иванова", phone: "" };
        await call("profile", profile);
        assert.equal((await call("profile", { ...profile, first_name: "  " }, 400)).field, "first_name");
        assert.equal((await call("profile", { ...profile, phone: "abc" }, 400)).field, "phone");
        await call("draft", { id: "", title: " " }, 400);
        await call("draft", { id: "missing", title: "Сайт" }, 404);
        assert.equal((await call("session")).first_name, "Анна");
        const draft = await call("draft", { id: "", title: "Студия" });
        await call("draft", { id: draft.id, title: "Студия цветов" });
        const trial = await call("trial", {});
        assert.ok(trial.trial_until);
        assert.deepEqual(await call("trial", {}), trial);
        await call("logout", {});
        await call("dashboard", undefined, 401);
        await call("draft", { id: "", title: "Сайт" }, 401);
        await call("register", { ...user, email: "other@example.org" });
        assert.deepEqual(await call("dashboard"), { drafts: [], trial_until: null });
        await call("draft", { id: draft.id, title: "Чужой" }, 404);
        await call("logout", {});
        assert.equal(await call("session"), null);
        await call("profile", profile, 401);
        await stop();
        server = await start();
        await call("login", { ...user, password: "incorrect" }, 401);
        assert.equal((await call("login", user)).last_name, "Иванова");
        assert.equal((await call("dashboard")).drafts[0].title, "Студия цветов");
    } finally {
        await stop();
        await rm(dir, { recursive: true });
    }
});
