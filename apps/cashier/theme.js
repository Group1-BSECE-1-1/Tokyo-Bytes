const root = document.documentElement;
const themeButton = document.getElementById("theme-toggle");

if (themeButton) {

    function applyTheme(theme) {
        root.setAttribute("data-theme", theme);

        themeButton.textContent = theme === "dark"
            ? "☀️ Light mode"
            : "🌙 Dark mode";

        themeButton.setAttribute(
            "aria-pressed",
            String(theme === "dark")
        );

        try {
            localStorage.setItem("tokyo-cashier-theme", theme);
        } catch (error) {
            console.warn("Unable to save theme.");
        }
    }

    let savedTheme = "light";

    try {
        savedTheme =
            localStorage.getItem("tokyo-cashier-theme") === "dark"
                ? "dark"
                : "light";
    } catch (error) {
        console.warn("Unable to load theme.");
    }

    applyTheme(savedTheme);

    themeButton.addEventListener("click", () => {
        const currentTheme = root.getAttribute("data-theme");

        applyTheme(
            currentTheme === "dark" ? "light" : "dark"
        );
    });

} else {
    console.error("Theme button not found.");
}