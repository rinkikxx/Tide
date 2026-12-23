export function fieldError(name, value) {
    const text = typeof value === "string" ? value.trim() : "";
    switch (name) {
        case "email":
            if (!text)
                return "Введите электронную почту.";
            if (text.length > 254 || !/^[^\s@.]+(?:\.[^\s@.]+)*@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(text)) {
                return "Введите адрес в формате name@example.com.";
            }
            break;
        case "password":
            if (typeof value !== "string" || !value)
                return "Введите пароль.";
            if (value.length < 8 || value.length > 128)
                return "Пароль должен содержать от 8 до 128 символов.";
            break;
        case "first_name":
        case "last_name":
            if (!text)
                return name === "first_name" ? "Введите имя." : "Введите фамилию.";
            if (text.length > 60 || !/^\p{L}[\p{L}\p{M} ’'-]*$/u.test(text)) {
                return "Используйте буквы, пробелы, дефисы или апострофы. До 60 символов.";
            }
            break;
        case "phone":
            if (typeof value !== "string" || (text && (!/^\+?[\d ()-]{7,24}$/.test(text) ||
                !/^\d{7,15}$/.test(text.replace(/\D/g, ""))))) {
                return "Введите от 7 до 15 цифр, например +7 900 123-45-67.";
            }
            break;
        case "title":
            if (!text)
                return "Введите название сайта.";
            if (text.length > 80)
                return "Сократите название до 80 символов.";
    }
    return "";
}
