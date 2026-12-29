const DIAL_MARKS = [
    { perMile: 0, fill: 0 },
    { perMile: 0.5, fill: 17.5 },
    { perMile: 0.75, fill: 27.5 },
    { perMile: 1, fill: 37.5 },
    { perMile: 1.25, fill: 50 },
    { perMile: 2.5, fill: 87.5 },
    { perMile: 3.5, fill: 100 }
];
const GOOD_PER_MILE = 1;
const GREAT_PER_MILE = 1.25;

const CALL_FOR_GRADE = {
    S: "GRAB IT",
    A: "TAKE IT",
    B: "TAKE IT",
    C: "PROBABLY",
    D: "YOUR CALL",
    F: "SKIP IT"
};

const GOLD_STAR = "★";

const noSetupCard = document.getElementById("no-setup");
const calculatorBody = document.getElementById("calc-body");

const payBox = document.getElementById("offer-pay");
const milesBox = document.getElementById("offer-miles");
const appMinutesBox = document.getElementById("offer-minutes");
const orderKind = document.getElementById("order-kind");
const orderKindBoxes = document.querySelectorAll("input[name=orderKind]");
const offerExtras = document.getElementById("offer-extras");
const payLabel = document.getElementById("pay-label");
const milesLabel = document.getElementById("miles-label");
const easyRule = document.getElementById("easy-rule");
const verdictKeep = document.getElementById("verdict-keep");
const verdictWhy = document.getElementById("verdict-why");
const storeBox = document.getElementById("offer-store");
const storeList = document.getElementById("store-list");
const storeNote = document.getElementById("store-note");
const timeNote = document.getElementById("time-note");
const nothingTypedYetCard = document.getElementById("verdict-empty");
const answerCard = document.getElementById("verdict-body");
const verdictCard = document.getElementById("verdict");

const gradeLetter = document.getElementById("verdict-letter");
const hourlyReadout = document.getElementById("verdict-hourly");
const perMileReadout = document.getElementById("verdict-permile");
const callReadout = document.getElementById("verdict-call");

const factTime = document.getElementById("fact-time");
const factCosts = document.getElementById("fact-costs");

const mathPerMile = document.getElementById("math-permile");
const mathPay = document.getElementById("math-pay");
const mathGas = document.getElementById("math-gas");
const mathWear = document.getElementById("math-wear");
const mathTax = document.getElementById("math-tax");
const mathKeep = document.getElementById("math-keep");

const skipButton = document.getElementById("btn-skip");
const takeButton = document.getElementById("btn-take");

const todayKept = document.getElementById("today-kept");
const todaySeen = document.getElementById("today-seen");
const todayTaken = document.getElementById("today-taken");
const todayHourly = document.getElementById("today-hourly");
const todayPerMile = document.getElementById("today-permile");

const cheatSheetButton = document.getElementById("sheet-open");
const cheatSheetCloseButton = document.getElementById("sheet-close");
const cheatSheetOverlay = document.getElementById("sheet-overlay");
const cheatSheetPanel = document.getElementById("sheet");
const goodButton = document.getElementById("seg-good");
const greatButton = document.getElementById("seg-great");
const cheatSheetRows = document.querySelectorAll("#sheet-list .pay-row");
const cheatSheetHeadline = document.getElementById("sheet-quick");
const cheatSheetChips = document.querySelectorAll("#sheet-chips span");

const ROUGH_MONEY_FORMAT = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", trailingZeroDisplay: "stripIfInteger" });

const payNeededToHit = (miles, goalPerMile, car) => {
    const deduction = mileageDeductionFor(miles, car);
    const keepWanted = Math.max(goalPerMile * miles, TINY_KEEP);
    const payBeforeTax = keepWanted + gasCostFor(miles, car) + wearAndTearCostFor(miles, car);
    if (payBeforeTax <= deduction) return payBeforeTax;

    return (payBeforeTax - deduction * car.taxRate) / (1 - car.taxRate);
};

const easyRuleFor = (goalPerMile, car) => {
    const perMile = payNeededToHit(100, goalPerMile, car) / 100;
    return money(Math.ceil(perMile * 20) / 20);
};

const dialFillFor = (perMile, grade) => {
    if (perMile <= 0) return 0;

    const above = DIAL_MARKS.findIndex((mark) => perMile < mark.perMile);
    if (above === -1) return grade === "S" ? 100 : 87;

    const low = DIAL_MARKS[above - 1];
    const high = DIAL_MARKS[above];
    const fill = low.fill + (high.fill - low.fill) * (perMile - low.perMile) / (high.perMile - low.perMile);
    if (grade === "C") return Math.min(fill, 37);
    return grade === "A" ? Math.min(fill, 87) : fill;
};

const SHAPE_OF_KIND = {
    one: { stores: 1, drops: 1 },
    same: { stores: 1, drops: 2 },
    two: { stores: 2, drops: 2 }
};

const pickedKind = () => {
    return [...orderKindBoxes].find((box) => box.checked)?.value ?? "one";
};

const pickKind = (kind) => {
    for (const box of orderKindBoxes) box.checked = box.value === kind;
};

const readTypedOffer = () => {
    const pay = Number(payBox.value);
    const miles = Number(milesBox.value);

    const payIsUsable = payBox.value.trim() !== "" && Number.isFinite(pay) && pay >= 0;
    const milesAreUsable = milesBox.value.trim() !== "" && Number.isFinite(miles) && miles > 0;

    if (!payIsUsable || !milesAreUsable) return null;

    const appMinutes = Number(appMinutesBox.value);

    return {
        pay: pay,
        miles: miles,
        appMinutes: appMinutes > 0 && appMinutes <= LONGEST_TRIP_MINUTES * 2 ? appMinutes : null,
        ...SHAPE_OF_KIND[pickedKind()],
        store: storeBox.value.trim()
    };
};

let habits = null;

const refreshHabits = () => {
    const settings = loadSettings();
    const offers = offersNotDeleted();

    habits = carIsSetUp(settings) ? learnHabits(offers, carFrom(settings, new Date())) : null;
    storeList.replaceChildren(...knownStores(offers).map((store) => new Option(store.name, store.name)));
};

const showStoreNote = () => {
    const known = learnStoreWait(habits, storeBox.value);
    storeNote.hidden = known.visits === 0;
    storeNote.textContent = "You usually wait about " + Math.round(known.minutes) + " min here (" +
        (known.visits === 1 ? "1 visit" : known.visits + " visits") + ").";
};

const showTimeNote = (offer) => {
    timeNote.hidden = offer.appMinutes === null;
    if (offer.appMinutes === null) return;

    const source = habits.trips.length === 0 ? "your setup" :
        habits.trips.length === 1 ? "your 1 timed trip" : "your " + habits.trips.length + " timed trips";
    timeNote.textContent = "The app says " + Math.round(offer.appMinutes) + " min. We used " +
        Math.round(offer.minutes) + ", going by " + source + ".";
};

let offerOnScreen = null;

const showNothingTypedYet = () => {
    offerOnScreen = null;
    nothingTypedYetCard.hidden = false;
    timeNote.hidden = true;
    answerCard.hidden = true;
    verdictCard.dataset.grade = "";
    verdictCard.style.setProperty("--fill", "0%");
    perMileReadout.dataset.grade = "";
    if (!practicing) document.dispatchEvent(new CustomEvent("offerchange", { detail: null }));
};

const showOffer = (offer) => {
    offerOnScreen = offer;
    nothingTypedYetCard.hidden = true;
    answerCard.hidden = false;

    if (verdictCard.dataset.grade !== offer.grade) replayPop(gradeLetter);

    gradeLetter.textContent = offer.grade === "S" ? GOLD_STAR : offer.grade;
    callReadout.textContent = CALL_FOR_GRADE[offer.grade];
    verdictCard.dataset.grade = offer.grade;

    verdictCard.style.setProperty("--fill", dialFillFor(offer.perMile, offer.grade) + "%");

    hourlyReadout.textContent = ROUGH_MONEY_FORMAT.format(Math.round(offer.hourly));
    verdictKeep.textContent = money(offer.keep);
    verdictWhy.hidden = !isTooTiny(offer.keep, offer.perMile);
    perMileReadout.textContent = money(offer.perMile);
    perMileReadout.dataset.grade = offer.grade;

    factTime.textContent = Math.round(offer.minutes) + " min";
    factCosts.textContent = money(offer.gas + offer.wear + offer.tax);

    mathPay.textContent = money(offer.pay);
    mathPerMile.textContent = money(offer.pay / offer.miles);
    mathGas.textContent = money(offer.gas);
    mathWear.textContent = money(offer.wear);
    mathTax.textContent = money(offer.tax);
    mathKeep.textContent = money(offer.keep);
    showTimeNote(offer);
    if (!practicing) document.dispatchEvent(new CustomEvent("offerchange", { detail: offer }));
};

const updateVerdict = () => {
    const settings = loadSettings();
    const carIsReady = carIsSetUp(settings);
    if (carIsReady && habits === null) refreshHabits();
    const typed = readTypedOffer();

    noSetupCard.hidden = carIsReady;
    calculatorBody.hidden = !carIsReady;
    cheatSheetButton.hidden = !carIsReady;

    if (!carIsReady || typed === null) {
        showNothingTypedYet();
    } else {
        const minutes = estimateMinutes(typed, habits);
        showOffer({ ...typed, ...evaluateOffer(typed.pay, typed.miles, false, habits.car, minutes) });
    }

    if (carIsReady) {
        showStoreNote();
        easyRule.textContent = easyRuleFor(GOOD_PER_MILE, habits.car);
    }

    if (carIsReady && cheatSheetOverlay.open) {
        fillCheatSheet();
    }
};

const refreshTodayBar = () => {
    const totals = summarizeOffers(offersFromToday());

    todayKept.textContent = totals.took === 0 ? "—" : money(totals.kept);
    todaySeen.textContent = totals.seen;
    todayTaken.textContent = totals.took;
    todayHourly.textContent = totals.hourly === null ? "—" : ROUGH_MONEY_FORMAT.format(Math.round(totals.hourly));
    todayPerMile.textContent = totals.perMile === null ? "—" : money(totals.perMile);
    todayPerMile.dataset.grade = gradeFor(totals.kept, totals.perMile);
};

const clearForm = (keepTyping) => {
    payBox.value = "";
    milesBox.value = "";
    appMinutesBox.value = "";
    pickKind("one");
    offerExtras.open = false;
    storeBox.value = "";
    updateVerdict();
    if (keepTyping) payBox.focus();
};

const offerCanBeSaved = (offer) => {
    return offer !== null && Number.isFinite(offer.hourly) && Number.isFinite(offer.perMile);
};

const logOffer = (took) => {
    let savedId = null;

    if (offerCanBeSaved(offerOnScreen)) {
        const id = newOfferId();
        const saved = addOffer({
            v: 4,
            id: id,
            at: new Date().toISOString(),
            took: took,
            pay: offerOnScreen.pay,
            miles: offerOnScreen.miles,
            farTrip: offerOnScreen.farTrip,
            appMinutes: offerOnScreen.appMinutes,
            stores: offerOnScreen.stores,
            drops: offerOnScreen.drops,
            store: offerOnScreen.store,
            minutes: offerOnScreen.minutes,
            gas: offerOnScreen.gas,
            wear: offerOnScreen.wear,
            tax: offerOnScreen.tax,
            taxRate: habits.car.taxRate,
            keep: offerOnScreen.keep,
            hourly: offerOnScreen.hourly,
            perMile: offerOnScreen.perMile,
            grade: offerOnScreen.grade
        });

        if (saved) {
            savedId = id;
            refreshHabits();
        } else {
            window.alert("Couldn’t save that one. Your phone’s storage might be full.");
        }

        refreshTodayBar();
    }

    clearForm(savedId === null || !took);
    return savedId;
};

let cheatSheetGoal = GOOD_PER_MILE;

const fillCheatSheet = () => {
    const settings = loadSettings();
    const car = habits.car;
    const milesYouTyped = Math.round(Number(milesBox.value));

    cheatSheetRows.forEach((row) => {
        const miles = Number(row.dataset.miles);
        const askingPrice = payNeededToHit(miles, cheatSheetGoal, car).toFixed(2);
        const [dollars, cents] = askingPrice.split(".");

        row.querySelector(".pay-row__dollars").textContent = dollars;
        row.querySelector(".pay-row__cents").textContent = "." + cents;

        const isYourOffer = miles === milesYouTyped;
        row.classList.toggle("pay-row--yours", isYourOffer);
        row.querySelector(".pay-row__flag").hidden = !isYourOffer;
    });

    cheatSheetHeadline.textContent = easyRuleFor(cheatSheetGoal, car) + " a mile or more";

    const chipText = [
        (settings.mpg || "?") + " mpg",
        "$" + (Number(settings.gasPrice) || 0).toFixed(2) + " /gal",
        settings.homeState || "?",
        Math.round(car.wearCentsPerMile) + "¢ wear a mile"
    ];

    cheatSheetChips.forEach((chip, index) => {
        chip.textContent = chipText[index];
    });
};

const openCheatSheet = () => {
    fillCheatSheet();
    openSheet(cheatSheetOverlay, cheatSheetPanel);
};

const closeCheatSheet = () => {
    closeSheet(cheatSheetOverlay, cheatSheetPanel, 320);
};

const setCheatSheetGoal = (goalPerMile, buttonToTurnOn, buttonToTurnOff) => {
    cheatSheetGoal = goalPerMile;

    buttonToTurnOn.classList.add("seg__button--on");
    buttonToTurnOn.setAttribute("aria-pressed", "true");
    buttonToTurnOff.classList.remove("seg__button--on");
    buttonToTurnOff.setAttribute("aria-pressed", "false");

    fillCheatSheet();
};

const moveToMilesOnEnter = (event) => {
    if (event.key === "Enter") {
        event.preventDefault();
        milesBox.focus();
    }
};

const moveToStoreOnEnter = (event) => {
    if (event.key === "Enter") {
        event.preventDefault();
        storeBox.focus();
    }
};

const closeKeyboardOnEnter = (event) => {
    if (event.key === "Enter") {
        event.preventDefault();
        event.target.blur();
    }
};

const jumpToMiles = (event) => {
    const justTyped = event.inputType?.startsWith("insert");
    if (justTyped && /^\d+\.\d\d$/.test(payBox.value) && milesBox.value === "") milesBox.focus();
};

payBox.addEventListener("input", updateVerdict);
payBox.addEventListener("input", jumpToMiles);
payBox.addEventListener("keydown", moveToMilesOnEnter);
milesBox.addEventListener("input", updateVerdict);
milesBox.addEventListener("keydown", closeKeyboardOnEnter);

for (const box of [appMinutesBox, storeBox, ...orderKindBoxes]) {
    box.addEventListener("input", updateVerdict);
}

appMinutesBox.addEventListener("keydown", moveToStoreOnEnter);
storeBox.addEventListener("keydown", closeKeyboardOnEnter);

skipButton.addEventListener("click", () => logOffer(false));
takeButton.addEventListener("click", () => takeOffer());

cheatSheetButton.addEventListener("click", openCheatSheet);
cheatSheetCloseButton.addEventListener("click", closeCheatSheet);

cheatSheetOverlay.addEventListener("click", (event) => {
    if (event.target === cheatSheetOverlay) closeCheatSheet();
});

cheatSheetOverlay.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeCheatSheet();
});

goodButton.addEventListener("click", () => setCheatSheetGoal(GOOD_PER_MILE, goodButton, greatButton));
greatButton.addEventListener("click", () => setCheatSheetGoal(GREAT_PER_MILE, greatButton, goodButton));

window.addEventListener("pageshow", (event) => {
    if (event.persisted) {
        habits = null;
        updateVerdict();
        refreshTodayBar();
    }
});

updateVerdict();
refreshTodayBar();
