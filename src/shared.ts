import { fieldError } from "./validation.js";

export type Account = {
    email: string;
    first_name: string | null;
    last_name: string | null;
    phone: string | null;
};

export function element<T extends HTMLElement>(selector: string): T {
    const node = document.querySelector<T>(selector);
    if (!node) throw new Error("Не найден элемент " + selector);
    return node;
}

export function setupValidation(form: HTMLFormElement) {
    const fields = Array.from(form.querySelectorAll<HTMLInputElement>("input[name]"));
    const hints = new Map<HTMLInputElement, HTMLElement>();
    form.noValidate = true;

    function show(input: HTMLInputElement, message: string) {
        const hint = hints.get(input)!;
        hint.textContent = message;
        hint.hidden = !message;
        if (message) input.setAttribute("aria-invalid", "true");
        else input.removeAttribute("aria-invalid");
    }

    function clear() {
        fields.forEach(input => show(input, ""));
    }

    for (const input of fields) {
        const hint = document.createElement("span");
        hint.id = input.id + "-error";
        hint.className = "field-error";
        hint.hidden = true;
        input.after(hint);
        input.setAttribute("aria-describedby", hint.id);
        hints.set(input, hint);
        input.addEventListener("input", () => {
            if (!hint.hidden) show(input, fieldError(input.name, input.value));
        });
    }
    form.addEventListener("reset", clear);
    form.addEventListener("submit", event => {
        for (const input of fields) show(input, fieldError(input.name, input.value));
        const first = fields.find(input => !hints.get(input)!.hidden);
        if (first) {
            event.preventDefault();
            event.stopImmediatePropagation();
            first.focus();
        }
    }, true);
    return clear;
}

export class RequestError extends Error {
    field?: string;
}

export function reportError(error: unknown, box: HTMLElement): void {
    if (error instanceof RequestError && error.field) {
        const input = box.closest("form")?.elements.namedItem(error.field);
        if (input instanceof HTMLInputElement) {
            const hint = element("#" + input.id + "-error");
            hint.textContent = error.message;
            hint.hidden = false;
            input.setAttribute("aria-invalid", "true");
            input.focus();
            return;
        }
    }
    box.textContent = error instanceof RequestError ? error.message : "Произошла ошибка. Повторите попытку.";
    box.hidden = false;
    box.scrollIntoView({ block: "nearest" });
}

const api = location.port === "5500" ? `http://${location.hostname}:3000/api` : "/api";
export async function request<T>(action: string, data?: FormData): Promise<T> {
    const response = await fetch(api + "/" + action, {
        signal: AbortSignal.timeout(15000),
        credentials: "include",
        ...(data && {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(Object.fromEntries(data.entries()))
        })
    }).catch(() => {
        throw new RequestError(data
            ? "Нет ответа от сервера. Проверьте соединение и убедитесь, что изменения сохранились."
            : "Не удалось загрузить данные. Проверьте соединение и обновите страницу.");
    });
    if (response.status === 401 && location.pathname.endsWith("/account.html")) {
        location.replace("index.html#expired");
        throw new Error("Сеанс истёк.");
    }
    const result = await response.json().catch(() => {
        throw new RequestError("Не удалось прочитать ответ сервера. Повторите попытку позже.");
    });
    if (!response.ok) {
        const error = new RequestError(result?.error || "Не удалось выполнить запрос.");
        error.field = result?.field;
        throw error;
    }
    return result;
}

const toggle = element<HTMLButtonElement>(".theme-toggle");

function setTheme(dark: boolean): void {
    document.documentElement.dataset.theme = dark ? "dark" : "blue";
    toggle.setAttribute("aria-checked", String(dark));
}

try {
    setTheme((localStorage.getItem("tide-theme") ?? localStorage.getItem("tide-palette")) === "dark");
} catch {
    setTheme(false);
}

toggle.addEventListener("click", () => {
    setTheme(document.documentElement.dataset.theme !== "dark");
    try {
        localStorage.setItem("tide-theme", document.documentElement.dataset.theme!);
    } catch {
        // Тема доступна и без сохранения.
    }
});

window.addEventListener("storage", event => {
    if (event.key === "tide-theme") setTheme(event.newValue === "dark");
});
