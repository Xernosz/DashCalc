const sumTook = document.getElementById("sum-took");
const sumSkipped = document.getElementById("sum-skipped");
const sumKept = document.getElementById("sum-kept");
const sumMiles = document.getElementById("sum-miles");
const sumHourly = document.getElementById("sum-hourly");
const sumPerMile = document.getElementById("sum-permile");

const entryCount = document.getElementById("entry-count");
const nothingLoggedCard = document.getElementById("entry-blank");
const entryList = document.getElementById("entry-list");
const gradeStrip = document.getElementById("grade-strip");

const undoBar = document.getElementById("undo-bar");
const undoButton = document.getElementById("undo-btn");

const DAY_FORMAT = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" });
const TIME_FORMAT = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

const moneyOrDash = (amount) => {
    return Number.isFinite(amount) ? money(amount) : "—";
};

const milesOrDash = (miles) => {
    return Number.isFinite(miles) ? miles + " mi" : "— mi";
};

const perMileOf = (offer) => {
    if (Number.isFinite(offer.perMile)) return offer.perMile;
    return offer.keep / milesDriven(offer.miles, offer.farTrip);
};

const timeOfDay = (isoDate) => {
    const moment = new Date(isoDate);
    return Number.isNaN(moment.getTime()) ? "" : TIME_FORMAT.format(moment);
};

const workDayLabel = (isoDate) => {
    const moment = new Date(isoDate);
    if (Number.isNaN(moment.getTime())) return "Earlier";

    const now = new Date();
    const dayBefore = new Date(now);
    dayBefore.setDate(dayBefore.getDate() - 1);

    if (workDayOf(moment) === workDayOf(now)) return "Today";
    if (workDayOf(moment) === workDayOf(dayBefore)) return "Yesterday";

    const shifted = new Date(moment);
    shifted.setHours(shifted.getHours() - NEW_DAY_STARTS_AT_HOUR);
    return DAY_FORMAT.format(shifted);
};

const spanWith = (className, text) => {
    const span = document.createElement("span");
    span.className = className;
    span.textContent = text;
    return span;
};

const parseEditedNumber = (text) => {
    return Number(text.replace("$", "").replace("mi", "").trim());
};

const commitFieldOnEnter = (event) => {
    if (event.key === "Enter") {
        event.preventDefault();
        event.target.blur();
    }
};

const offersNewestFirst = () => {
    return offersNotDeleted().sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0));
};

const saveEditedField = (event) => {
    const entry = event.target.closest(".entry");
    const field = event.target.dataset.field;
    const value = parseEditedNumber(event.target.textContent);
    const shownText = event.target.dataset.shown;

    if (value === parseEditedNumber(shownText)) {
        event.target.textContent = shownText;
        return;
    }

    const makesSense = field === "pay" ? value >= 0 : value > 0;
    if (Number.isFinite(value) && makesSense) {
        updateOfferField(entry.dataset.id, field, value);
    }

    const offers = offersNewestFirst();
    const offer = offers.find((offer) => offer.id === entry.dataset.id);

    showTotals(offers);
    if (offer !== undefined) entry.replaceWith(buildEntry(offer));
};

const editableSpan = (className, text, field, label) => {
    const span = spanWith(className, text);
    span.contentEditable = "plaintext-only";
    span.inputMode = "decimal";
    span.enterKeyHint = "done";
    span.dataset.field = field;
    span.dataset.shown = text;
    span.setAttribute("role", "textbox");
    span.setAttribute("aria-label", label);
    span.addEventListener("blur", saveEditedField);
    span.addEventListener("keydown", commitFieldOnEnter);
    return span;
};

const buildEntry = (offer) => {
    const grade = gradeOf(offer);
    const payValue = editableSpan("entry__pay", moneyOrDash(offer.pay), "pay", "Pay");
    const milesValue = editableSpan("entry__miles", milesOrDash(offer.miles), "miles", "Miles");

    const topLine = document.createElement("div");
    topLine.className = "entry__top";
    topLine.append(payValue, milesValue);

    const rateLine = document.createElement("div");
    rateLine.className = "entry__rates";
    rateLine.append(
        spanWith("entry__rate", moneyOrDash(perMileOf(offer)) + " a mile"),
        spanWith("entry__rate", "kept " + moneyOrDash(offer.keep))
    );

    const stamp = document.createElement("time");
    stamp.dateTime = offer.at;
    stamp.textContent = timeOfDay(offer.at);

    const metaLine = document.createElement("div");
    metaLine.className = "entry__meta";
    metaLine.append(spanWith("entry__tag " + (offer.took ? "entry__tag--took" : "entry__tag--skipped"),
        offer.took ? "Took" : "Skipped"));
    if (offer.trip) metaLine.append(spanWith("entry__tag entry__tag--timed", offer.trip.cancelled ? "Cancelled" : "Timed"));
    if (offer.farTrip) metaLine.append(spanWith("entry__tag entry__tag--far", "Far trip"));
    metaLine.append(stamp);

    const details = document.createElement("div");
    details.className = "entry__main";
    details.append(topLine);
    if (storeKey(offer.store) !== "") details.append(spanWith("entry__store", offer.store));
    details.append(rateLine, metaLine);

    const deleteButton = document.createElement("button");
    deleteButton.className = "entry__del";
    deleteButton.type = "button";
    deleteButton.dataset.id = offer.id;
    deleteButton.setAttribute("aria-label", "Delete this dash");
    const trashIcon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const trashShape = document.createElementNS("http://www.w3.org/2000/svg", "use");
    trashIcon.setAttribute("class", "icon");
    trashIcon.setAttribute("aria-hidden", "true");
    trashShape.setAttribute("href", "icons/ui.svg#trash");
    trashIcon.append(trashShape);
    deleteButton.append(trashIcon);

    const entry = document.createElement("article");
    entry.className = "entry";
    entry.dataset.grade = grade;
    entry.dataset.id = offer.id;
    entry.append(spanWith("entry__grade", grade === "S" ? "★" : grade), details, deleteButton);

    return entry;
};

const SLOW_STORES_SHOWN = 5;

const showShift = (offers) => {
    const shift = realShift(offers);
    const row = document.getElementById("shift-row");
    row.hidden = shift.betweenMinutes <= 0;
    if (row.hidden) return;

    let note = Math.round(shift.betweenMinutes) + " min between " + shift.trips + " timed trips";
    if (shift.unpaidMiles >= 0.1) note += ", and about " + shift.unpaidMiles.toFixed(1) + " unpaid miles, already taken out of what you kept";
    document.getElementById("shift-hourly").textContent = "$" + Math.round(shift.hourly);
    document.getElementById("shift-note").textContent = note + ".";
};

const showYear = (offers) => {
    const year = new Date().getFullYear();
    const taken = offers.filter((offer) => offer.took && new Date(offer.at).getFullYear() === year && offer.miles > 0);
    const miles = addUpMilesDriven(taken);
    const taxBreak = taken.reduce((total, offer) => {
        return total + milesDriven(offer.miles, offer.farTrip) * irsCentsPerMileOn(new Date(offer.at)) / 100;
    }, 0);

    document.getElementById("year-row").hidden = miles === 0;
    document.getElementById("year-label").textContent = "Miles in " + year;
    document.getElementById("year-miles").textContent = miles.toFixed(1);
    document.getElementById("year-note").textContent = "Could take about " + money(taxBreak) + " off the pay you owe taxes on.";
};

const showStores = (offers) => {
    const slowest = knownStores(offers)
        .filter((store) => store.waits.length > 0)
        .map((store) => ({ name: store.name, visits: store.waits.length, wait: averageWithStart(0, 0, store.waits) }))
        .sort((a, b) => b.wait - a.wait)
        .slice(0, SLOW_STORES_SHOWN);

    document.getElementById("stores").hidden = slowest.length === 0;
    document.getElementById("store-rows").replaceChildren(...slowest.map((store) => {
        const visits = document.createElement("small");
        visits.textContent = store.visits === 1 ? "1 visit" : store.visits + " visits";
        const label = spanWith("tally__label", store.name);
        label.append(visits);

        const wait = document.createElement("b");
        wait.textContent = Math.round(store.wait);
        const value = spanWith("tally__value", "");
        value.append(wait, " min wait");

        const row = document.createElement("div");
        row.className = "tally__row";
        row.append(label, value);
        return row;
    }));
};

const showTally = (offers) => {
    showShift(offers);
    showYear(offers);
    showStores(offers);
    document.getElementById("tally").hidden = document.getElementById("shift-row").hidden && document.getElementById("year-row").hidden;
};

const showTotals = (offers) => {
    showTally(offers);
    const totals = summarizeOffers(offers);

    sumTook.textContent = totals.took;
    sumSkipped.textContent = totals.skipped;
    sumKept.textContent = totals.took > 0 ? money(totals.kept) : "—";
    sumMiles.textContent = totals.took > 0 ? totals.miles.toFixed(1) : "—";
    sumHourly.textContent = totals.hourly === null ? "—" : "$" + Math.round(totals.hourly);
    sumPerMile.textContent = totals.perMile === null ? "—" : money(totals.perMile);
    sumPerMile.dataset.grade = gradeFor(totals.kept, totals.perMile);

    gradeStrip.replaceChildren(...offers.slice(0, 12).reverse().map((offer) => {
        const grade = gradeOf(offer);
        const chip = spanWith("strip__chip" + (offer.took ? "" : " strip__chip--skipped"), grade === "S" ? "★" : grade);
        chip.dataset.grade = grade;
        return chip;
    }));

    entryCount.textContent = offers.length === 1 ? "1 dash" : offers.length + " dashes";
    nothingLoggedCard.hidden = offers.length > 0;
};

const showJournal = () => {
    const newestFirst = offersNewestFirst();

    showTotals(newestFirst);
    entryList.replaceChildren();

    let dayShown = null;
    newestFirst.forEach((offer) => {
        const day = workDayLabel(offer.at);
        if (day !== dayShown) {
            dayShown = day;
            const heading = document.createElement("h3");
            heading.className = "entry-day";
            heading.textContent = day;
            entryList.append(heading);
        }
        entryList.append(buildEntry(offer));
    });
};

const UNDO_WINDOW_MS = 8000;
let undoTimeoutId = null;
let idPendingUndo = null;

undoBar.style.setProperty("--undo-time", UNDO_WINDOW_MS + "ms");

const hideUndoBar = () => {
    if (undoTimeoutId !== null) {
        window.clearTimeout(undoTimeoutId);
        undoTimeoutId = null;
    }

    idPendingUndo = null;
    undoBar.hidden = true;
};

const showUndoBar = (id) => {
    if (undoTimeoutId !== null) window.clearTimeout(undoTimeoutId);

    idPendingUndo = id;
    undoBar.hidden = false;
    undoBar.classList.remove("undo--timing");
    void undoBar.offsetWidth;
    undoBar.classList.add("undo--timing");
    undoTimeoutId = window.setTimeout(hideUndoBar, UNDO_WINDOW_MS);
};

entryList.addEventListener("click", (event) => {
    const deleteButton = event.target.closest(".entry__del");
    if (deleteButton === null) return;

    deleteOffer(deleteButton.dataset.id);
    showJournal();
    showUndoBar(deleteButton.dataset.id);
    undoButton.focus();
});

undoButton.addEventListener("click", () => {
    if (idPendingUndo === null) return;

    restoreOffer(idPendingUndo);
    showJournal();
    hideUndoBar();
});

const backupOpen = document.getElementById("backup-open");
const backupOverlay = document.getElementById("backup-overlay");
const backup = document.getElementById("backup");
const backupClose = document.getElementById("backup-close");
const restoreStatus = document.getElementById("restore-status");
const backupJsonButton = document.getElementById("backup-json");
const backupCsvButton = document.getElementById("backup-csv");
const restoreInput = document.getElementById("restore-input");

const openBackupPanel = () => {
    restoreStatus.textContent = "";
    restoreStatus.classList.remove("backup__status--good", "backup__status--bad");
    openSheet(backupOverlay, backup);
};

const closeBackupPanel = () => {
    closeSheet(backupOverlay, backup, 220);
};

backupOpen.addEventListener("click", openBackupPanel);
backupClose.addEventListener("click", closeBackupPanel);
backupOverlay.addEventListener("click", (event) => {
    if (event.target === backupOverlay) {
        closeBackupPanel();
    }
});

backupOverlay.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeBackupPanel();
});

const downloadFile = (fileName, text, type) => {
    const blob = new Blob([text], { type: type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.click();
    window.setTimeout(() => {
        URL.revokeObjectURL(url);
    }, 1000);
};

const makeBackupJson = () => {
    const backupData = { v: 1, savedAt: new Date().toISOString(), settings: loadSettings(), offers: offersNotDeleted() };
    return JSON.stringify(backupData, null, 2);
};

backupJsonButton.addEventListener("click", () => {
    downloadFile("dashcalc-backup-" + localDate(new Date()) + ".json", makeBackupJson(), "application/json");
});

const CSV_HEADER = [
    "date", "time", "took or skipped", "pay", "miles", "far trip",
    "miles driven", "minutes", "$ an hour", "$ a mile", "grade", "store", "timed", "store wait"
];

const twoDigits = (number) => {
    return String(number).padStart(2, "0");
};

const localDate = (moment) => {
    return moment.getFullYear() + "-" + twoDigits(moment.getMonth() + 1) + "-" + twoDigits(moment.getDate());
};

const numberOrEmpty = (value, places) => {
    return Number.isFinite(value) ? value.toFixed(places) : "";
};

const csvText = (text) => {
    const safe = String(text ?? "").replace(/^[=+\-@\t\r]/, "'$&");
    return safe === "" ? "" : "\"" + safe.replaceAll("\"", "\"\"") + "\"";
};

const csvRowFor = (offer) => {
    const moment = new Date(offer.at);
    const validMoment = !Number.isNaN(moment.getTime());
    const date = validMoment ? localDate(moment) : "";
    const time = validMoment ? twoDigits(moment.getHours()) + ":" + twoDigits(moment.getMinutes()) : "";
    const driven = Number.isFinite(offer.miles) ? milesDriven(offer.miles, offer.farTrip) : null;

    return [
        date,
        time,
        offer.took ? "took" : "skipped",
        numberOrEmpty(offer.pay, 2),
        numberOrEmpty(offer.miles, 2),
        offer.farTrip ? "yes" : "no",
        numberOrEmpty(driven, 2),
        numberOrEmpty(offer.minutes, 1),
        numberOrEmpty(offer.hourly, 2),
        numberOrEmpty(perMileOf(offer), 2),
        gradeOf(offer),
        csvText(offer.store),
        offer.trip ? "yes" : "no",
        numberOrEmpty(offer.trip?.wait, 1)
    ];
};

const makeBackupCsv = () => {
    const rows = [CSV_HEADER, ...offersNotDeleted().map(csvRowFor)];
    return rows.map((row) => row.join(",")).join("\n");
};

backupCsvButton.addEventListener("click", () => {
    downloadFile("dashcalc-journal-" + localDate(new Date()) + ".csv", makeBackupCsv(), "text/csv");
});

const showRestoreMessage = (text, isGood) => {
    restoreStatus.textContent = text;
    restoreStatus.classList.remove("backup__status--good", "backup__status--bad");
    restoreStatus.classList.add(isGood ? "backup__status--good" : "backup__status--bad");
};

const NOT_A_BACKUP_MESSAGE = "That file isn’t a DashCalc backup.";

const isObject = (value) => {
    return typeof value === "object" && value !== null;
};

const isUsableOffer = (offer) => {
    return isObject(offer) &&
        typeof offer.id === "string" &&
        typeof offer.at === "string" && !Number.isNaN(new Date(offer.at).getTime()) &&
        Number.isFinite(offer.pay) && offer.pay >= 0 &&
        Number.isFinite(offer.miles) && offer.miles > 0;
};

const LONGEST_STORE_NAME = 60;
const isDate = (value) => typeof value === "string" && !Number.isNaN(Date.parse(value));

const cleanTrip = (trip) => {
    if (!isObject(trip) || !isDate(trip.startedAt) || !isDate(trip.endedAt)) return undefined;

    return {
        startedAt: trip.startedAt,
        endedAt: trip.endedAt,
        wait: Number.isFinite(trip.wait) && trip.wait >= 0 ? trip.wait : null,
        unpaidMiles: Number.isFinite(trip.unpaidMiles) && trip.unpaidMiles >= 0 ? trip.unpaidMiles : 0,
        cancelled: trip.cancelled === true,
        counts: trip.counts === true,
        place: isSpot(trip.place) ? roundedSpot(trip.place) : undefined
    };
};

const cleanCount = (count, fallback) => {
    return Number.isInteger(count) && count >= 1 && count <= 20 ? count : fallback;
};

const cleanOffer = (offer) => {
    const cleaned = {
        ...offer,
        store: typeof offer.store === "string" ? offer.store.slice(0, LONGEST_STORE_NAME) : "",
        appMinutes: offer.appMinutes > 0 && Number.isFinite(offer.appMinutes) ? offer.appMinutes : null,
        stores: cleanCount(offer.stores, 1),
        drops: cleanCount(offer.drops, orderShape({ stops: cleanCount(offer.stops, 2) }).drops),
        trip: cleanTrip(offer.trip)
    };

    if (!["S", "A", "B", "C", "D", "F"].includes(offer.grade)) cleaned.grade = gradeOf(offer);
    if (!Number.isFinite(offer.taxRate)) delete cleaned.taxRate;
    return cleaned;
};

const restoreSettingsIfNeeded = (fileSettings) => {
    if (carIsSetUp(loadSettings())) return false;
    if (!isObject(fileSettings) || !carIsSetUp(fileSettings)) return false;

    return saveSettings({ ...fileSettings, v: 1 });
};

const restoreFromBackupText = (text) => {
    let backupData;
    try {
        backupData = JSON.parse(text);
    } catch {
        showRestoreMessage(NOT_A_BACKUP_MESSAGE, false);
        return;
    }

    if (!isObject(backupData) || backupData.v !== 1 || !Array.isArray(backupData.offers)) {
        showRestoreMessage(NOT_A_BACKUP_MESSAGE, false);
        return;
    }

    const usableOffers = backupData.offers.filter(isUsableOffer).map(cleanOffer);
    const skippedCount = backupData.offers.length - usableOffers.length;

    const savedOffers = loadOffers();
    const knownIds = new Set(savedOffers.map((offer) => offer.id));
    const newOffers = [];
    for (const offer of usableOffers) {
        if (!knownIds.has(offer.id)) {
            newOffers.push(offer);
            knownIds.add(offer.id);
        }
    }

    if (newOffers.length > 0) {
        const combined = [...savedOffers, ...newOffers];
        combined.sort((a, b) => new Date(a.at) - new Date(b.at));

        if (!saveOffers(combined)) {
            showRestoreMessage("Couldn’t save on this phone. Its storage is full.", false);
            return;
        }
    }

    const setupCameBack = restoreSettingsIfNeeded(backupData.settings);
    showJournal();

    let message = "Nothing new to add.";
    if (newOffers.length > 0) {
        message = "Added " + (newOffers.length === 1 ? "1 dash" : newOffers.length + " dashes") + ".";
    }
    if (setupCameBack) message += " Your setup came back too.";
    if (skippedCount > 0) message += " Skipped " + skippedCount + " that looked broken.";
    showRestoreMessage(message, true);
};

restoreInput.addEventListener("change", async (event) => {
    const file = event.target.files[0];
    if (file === undefined) return;

    restoreFromBackupText(await file.text());
    event.target.value = "";
});

showJournal();
