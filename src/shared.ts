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

const api = location.port === "5500" ? `http://${location.hostname}:3000/api` : "/api";
export async function request<T>(action: string, data?: FormData): Promise<T> {
    const response = await fetch(api + "/" + action, {
        credentials: "include",
        ...(data && {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(Object.fromEntries(data.entries()))
        })
    });
    if (response.status === 401 && location.pathname.endsWith("/account.html")) {
        location.replace("index.html#login");
        throw new Error("Сеанс истёк.");
    }
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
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
