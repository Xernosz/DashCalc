const HOURLY_THAT_FILLS_THE_DIAL = 40;
const GOOD_HOURLY = 20;
const GREAT_HOURLY = 25;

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
const stopsBox = document.getElementById("offer-stops");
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

const factKeep = document.getElementById("fact-keep");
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

const payNeededToHit = (miles, goalHourly, car) => {
    const hours = minutesForTrip(miles, car) / 60;
    const gas = gasCostFor(miles, car);
    const wear = wearAndTearCostFor(miles, car);
    const deduction = mileageDeductionFor(miles, car);
    const keepWanted = goalHourly * hours;
    const payBeforeTax = keepWanted + gas + wear;
    if (payBeforeTax <= deduction) return payBeforeTax;

    return (payBeforeTax - deduction * car.taxRate) / (1 - car.taxRate);
};

const readTypedOffer = () => {
    const pay = Number(payBox.value);
    const miles = Number(milesBox.value);

    const payIsUsable = payBox.value.trim() !== "" && Number.isFinite(pay) && pay >= 0;
    const milesAreUsable = milesBox.value.trim() !== "" && Number.isFinite(miles) && miles > 0;

    if (!payIsUsable || !milesAreUsable) return null;

    const appMinutes = Number(appMinutesBox.value);
    const stops = Math.round(Number(stopsBox.value));

    return {
        pay: pay,
        miles: miles,
        appMinutes: appMinutes > 0 && appMinutes <= LONGEST_TRIP_MINUTES * 2 ? appMinutes : null,
        stops: stops >= NORMAL_STOPS && stops <= 20 ? stops : NORMAL_STOPS,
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
    hourlyReadout.dataset.grade = "";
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

    const dialFill = Math.max(0, Math.min(100, (offer.hourly / HOURLY_THAT_FILLS_THE_DIAL) * 100));
    verdictCard.style.setProperty("--fill", dialFill + "%");

    hourlyReadout.textContent = money(offer.hourly);
    perMileReadout.textContent = money(offer.perMile);
    hourlyReadout.dataset.grade = offer.grade;
    perMileReadout.dataset.grade = offer.perMileMark;

    factKeep.textContent = money(offer.keep);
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

    if (carIsReady) showStoreNote();

    if (carIsReady && cheatSheetOverlay.open) {
        fillCheatSheet();
    }
};

const refreshTodayBar = () => {
    const totals = summarizeOffers(offersFromToday());

    todaySeen.textContent = totals.seen;
    todayTaken.textContent = totals.took;
    todayHourly.textContent = totals.hourly === null ? "—" : money(totals.hourly);
    todayPerMile.textContent = totals.perMile === null ? "—" : money(totals.perMile);
    todayHourly.dataset.grade = hourlyGrade(totals.hourly, totals.perMile);
    todayPerMile.dataset.grade = perMileGrade(totals.hourly, totals.perMile);
};

const clearForm = (keepTyping) => {
    payBox.value = "";
    milesBox.value = "";
    appMinutesBox.value = "";
    stopsBox.value = "";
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
            v: 3,
            id: id,
            at: new Date().toISOString(),
            took: took,
            pay: offerOnScreen.pay,
            miles: offerOnScreen.miles,
            farTrip: offerOnScreen.farTrip,
            appMinutes: offerOnScreen.appMinutes,
            stops: offerOnScreen.stops,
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

let cheatSheetGoalHourly = GOOD_HOURLY;

const fillCheatSheet = () => {
    const settings = loadSettings();
    const car = habits.car;
    const milesYouTyped = Math.round(Number(milesBox.value));

    cheatSheetRows.forEach((row) => {
        const miles = Number(row.dataset.miles);
        const askingPrice = payNeededToHit(miles, cheatSheetGoalHourly, car).toFixed(2);
        const [dollars, cents] = askingPrice.split(".");

        row.querySelector(".pay-row__dollars").textContent = dollars;
        row.querySelector(".pay-row__cents").textContent = "." + cents;

        const isYourOffer = miles === milesYouTyped;
        row.classList.toggle("pay-row--yours", isYourOffer);
        row.querySelector(".pay-row__flag").hidden = !isYourOffer;
    });

    const payForNoMiles = payNeededToHit(0, cheatSheetGoalHourly, car);
    const payPerMile = (payNeededToHit(10, cheatSheetGoalHourly, car) - payForNoMiles) / 10;
    const roundedBase = Math.round(payForNoMiles * 2) / 2;
    const roundedPerMile = Math.round(payPerMile * 4) / 4;
    cheatSheetHeadline.textContent = ROUGH_MONEY_FORMAT.format(roundedBase) + ", plus " +
        ROUGH_MONEY_FORMAT.format(roundedPerMile) + " a mile";

    const chipText = [
        (settings.mpg || "?") + " mpg",
        "$" + (Number(settings.gasPrice) || 0).toFixed(2) + " /gal",
        settings.homeState || "?",
        Math.round(car.waitMinutes) + " min wait",
        Math.round(car.speedMph) + " mph"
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

const setCheatSheetGoal = (goalHourly, buttonToTurnOn, buttonToTurnOff) => {
    cheatSheetGoalHourly = goalHourly;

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

payBox.addEventListener("input", updateVerdict);
payBox.addEventListener("keydown", moveToMilesOnEnter);
milesBox.addEventListener("input", updateVerdict);
milesBox.addEventListener("keydown", closeKeyboardOnEnter);

for (const box of [appMinutesBox, stopsBox, storeBox]) {
    box.addEventListener("input", updateVerdict);
}

appMinutesBox.addEventListener("keydown", moveToStoreOnEnter);
stopsBox.addEventListener("keydown", moveToStoreOnEnter);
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

goodButton.addEventListener("click", () => setCheatSheetGoal(GOOD_HOURLY, goodButton, greatButton));
greatButton.addEventListener("click", () => setCheatSheetGoal(GREAT_HOURLY, greatButton, goodButton));

window.addEventListener("pageshow", (event) => {
    if (event.persisted) {
        habits = null;
        updateVerdict();
        refreshTodayBar();
    }
});

updateVerdict();
refreshTodayBar();
