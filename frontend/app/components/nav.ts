/** Every page, grouped. The header, the phone bar and the command menu all read this. */
export const NAV = [
    {
        name: "Forecast",
        pages: [
            { name: "Overview", href: "/", hint: "The model's latest call and season record" },
            { name: "Predictions", href: "/predictions", hint: "Season map and every round's forecast" },
        ],
    },
    {
        name: "Model",
        pages: [
            { name: "Accuracy", href: "/accuracy", hint: "Every call against the result" },
            { name: "Compare", href: "/compare", hint: "Two drivers, side by side" },
            { name: "Simulator", href: "/simulator", hint: "Change the inputs and re-run" },
        ],
    },
    {
        name: "Season",
        pages: [
            { name: "Standings", href: "/standings", hint: "Drivers and constructors" },
            { name: "Results", href: "/results", hint: "Podiums, race by race" },
            { name: "Schedule", href: "/schedule", hint: "The calendar" },
            { name: "Tracks", href: "/tracks", hint: "Circuits on the world map" },
            { name: "Teams", href: "/teams", hint: "Cars and line-ups" },
        ],
    },
    {
        name: "ParcFermé",
        pages: [{ name: "ParcFermé AI", href: "/parcferme", hint: "Ask about drivers, races and rules" }],
    },
];

export const isActive = (href: string, path: string) =>
    href === "/" ? path === "/" : path.startsWith(href);
