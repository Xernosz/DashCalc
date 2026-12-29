const tripCard = document.getElementById("trip");
const tripTitle = document.getElementById("trip-title");
const tripRoute = document.getElementById("trip-route");
const tripDriving = document.getElementById("trip-driving");
const tripParked = document.getElementById("trip-parked");
const tripClocks = document.getElementById("trip-clocks");
const tripHint = document.getElementById("trip-hint");
const tripStoreRow = document.getElementById("trip-store-row");
const tripStore = document.getElementById("trip-store");
const tripNextButton = document.getElementById("trip-next");
const tripOtherButton = document.getElementById("trip-other");
const tripAnotherButton = document.getElementById("trip-another");
const tripUndoButton = document.getElementById("trip-undo");
const tripSkipButton = document.getElementById("trip-skip");
const tripCancelButton = document.getElementById("trip-cancel");
const tripStopButton = document.getElementById("trip-stop");
const tripResult = document.getElementById("trip-result");
const tripResultText = document.getElementById("trip-result-text");
const gpsBox = document.getElementById("use-gps");
const gpsHint = document.getElementById("gps-hint");

const finishOverlay = document.getElementById("finish-overlay");
const finishForm = document.getElementById("finish");
const finishTitle = document.getElementById("finish-title");
const finishClose = document.getElementById("finish-close");
const finishPay = document.getElementById("finish-pay");
const finishMiles = document.getElementById("finish-miles");
const finishMinutes = document.getElementById("finish-minutes");
const finishStore = document.getElementById("finish-store");
const finishNote = document.getElementById("finish-note");
const finishProblem = document.getElementById("finish-problem");

const stackOverlay = document.getElementById("stack-overlay");
const stackSheet = document.getElementById("stack");
const stackClose = document.getElementById("stack-close");
const stackSameButton = document.getElementById("stack-same");
const stackOtherButton = document.getElementById("stack-other");
const stackFinishButton = document.getElementById("stack-finish");

const NEXT_BUTTON = { store: "I’m at the store", left: "Got the food", drop: "Dropped it off" };
const JUST_TOOK_MINUTES = 30;
const GPS_HINT = gpsHint.textContent;
const CLOCK_FORMAT = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

const buildStop = (type, time, state) => {
    const stop = document.createElement("li");
    stop.className = "route__stop";
    stop.dataset.state = state;
    if (state === "next") stop.setAttribute("aria-current", "step");

    const name = document.createElement("span");
    name.className = "route__name";
    name.textContent = { start: "Took it", store: "Store", drop: "Drop" }[type];

    const clock = document.createElement("time");
    clock.className = "route__time";
    clock.textContent = time ? CLOCK_FORMAT.format(new Date(time)) : state === "missed" ? "missed" : "";
    stop.append(name, clock);
    return stop;
};

const showRoute = (trip, state) => {
    const stops = [buildStop("start", trip.startedAt, "done")];

    for (const event of trip.events) {
        if (event.type === "store" || event.type === "drop") stops.push(buildStop(event.type, event.at, event.at ? "done" : "missed"));
    }

    const storesAhead = state.parked ? state.storesLeft - 1 : state.storesLeft;
    const ahead = [...Array(Math.max(0, storesAhead)).fill("store"), ...Array(state.dropsLeft).fill("drop")];
    ahead.forEach((type, index) => stops.push(buildStop(type, null, index === 0 && !state.parked ? "next" : "later")));

    tripRoute.replaceChildren(...stops);
};

const hintFor = (state) => {
    if (state.finished) return "All dropped off. Save it to see what you kept.";
    if (state.parked) return "Car off? Then this wait isn’t costing you any gas.";
    if (state.next === "store") return state.storesLeft > 1 ? state.storesLeft + " stores to go." : "Tap when you park at the store.";
    return state.dropsLeft > 1 ? state.dropsLeft + " drop-offs to go." : "Tap when it’s dropped off.";
};

const showTrip = () => {
    let trip = currentTrip();
    if (trip !== null && trip.events.length === 0 && minutesBetween(trip.startedAt, new Date().toISOString()) > LONGEST_TRIP_MINUTES) {
        forgetTrip();
        trip = null;
    }

    tripCard.hidden = trip === null;
    orderKind.hidden = trip !== null;
    payLabel.textContent = trip === null ? "They pay" : "Extra pay";
    milesLabel.textContent = trip === null ? "Miles" : "Extra miles";
    if (trip === null) return;

    const state = readTrip(trip);
    const hasStoreName = storeKey(trip.offer.store) !== "";
    tripTitle.textContent = hasStoreName ? trip.offer.store : "On a trip";
    tripDriving.textContent = Math.floor(state.drivingMinutes);
    tripParked.textContent = Math.floor(state.parkedMinutes);
    tripClocks.dataset.now = state.finished ? "" : state.parked ? "parked" : "driving";
    tripHint.textContent = hintFor(state);

    tripNextButton.textContent = state.finished ? "Save this trip" : NEXT_BUTTON[state.next];
    tripOtherButton.hidden = state.finished || state.next !== "store" || state.pickedUp <= state.dropped;
    tripAnotherButton.hidden = state.finished;
    tripSkipButton.hidden = state.finished || state.next === "drop";
    tripStoreRow.hidden = !state.parked || trip.stores > 1 || (hasStoreName && document.activeElement !== tripStore);
    if (document.activeElement !== tripStore) tripStore.value = trip.offer.store ?? "";
    gpsBox.checked = loadSettings().useGps === true;

    showRoute(trip, state);
};

const saveTap = (trip) => {
    if (saveTrip(trip)) return true;
    window.alert("Couldn’t save that tap. Your phone’s storage might be full.");
    return false;
};

const tapTrip = (type) => {
    const trip = currentTrip();
    if (trip === null) return;

    if (readTrip(trip).finished) {
        openFinish(false);
        return;
    }

    addTripEvent(trip, type ?? readTrip(trip).next, new Date().toISOString());
    if (!saveTap(trip)) return;

    const tapped = trip.events.at(-1).type;
    if (tapped !== "left") rememberSpot(tapped).then(showTrip);
    showTrip();
    if (trip.endedAt !== null) openFinish(false);
};

const skipTap = () => {
    const trip = currentTrip();
    if (trip === null) return;

    const state = readTrip(trip);
    addTripEvent(trip, state.next, null);
    if (state.next === "store") addTripEvent(trip, "left", null);
    if (saveTap(trip)) showTrip();
};

const undoTap = () => {
    const trip = currentTrip();
    if (trip === null) return;

    if (trip.events.length === 0) {
        deleteOffer(trip.offerId);
        forgetTrip();
    } else {
        undoTripEvent(trip);
    }
    afterTripChange();
};

const nameStore = () => {
    const trip = currentTrip();
    if (trip === null) return;
    nameTripStore(trip.offerId, tripStore.value.trim());
    refreshHabits();
};

const typeAnotherOrder = () => {
    clearForm(false);
    payBox.focus({ preventScroll: true });
    payBox.closest(".card").scrollIntoView({ block: "center" });
};

const afterTripChange = () => {
    refreshHabits();
    refreshTodayBar();
    updateVerdict();
    showTrip();
};

const plainNumber = (number) => String(Number(number.toFixed(2)));

let finishingAsCancelled = false;
let takeNextAfterFinish = false;
let minutesFilledIn = "";
let clockWasBelievable = false;

const openFinish = (cancelled) => {
    const trip = currentTrip();
    if (trip === null) return;

    const minutes = trip.forgotToEnd ? null : minutesOnTrip(trip);
    const gpsMiles = trip.gpsMiles ?? 0;
    const notes = [];

    finishingAsCancelled = cancelled;
    clockWasBelievable = minutes !== null;
    finishTitle.textContent = cancelled ? "Order cancelled" : "How’d it go?";
    finishPay.value = cancelled ? "0" : trip.offer.pay.toFixed(2);
    finishMiles.value = plainNumber(Math.max(trip.offer.miles, gpsMiles));
    finishMinutes.value = String(Math.round(minutes ?? trip.offer.minutes));
    minutesFilledIn = finishMinutes.value;
    finishStore.value = trip.offer.store ?? "";
    finishProblem.textContent = "";

    if (cancelled) notes.push("Put in any pay you still got, and the miles you drove.");
    else if (trip.events.some((event) => event.type === "cancel")) notes.push("One order got cancelled, so check the pay and miles.");
    if (minutes === null) notes.push("We’re not sure when you finished, so the time is our guess. Fix it if you know it.");
    if (!cancelled && gpsMiles > trip.offer.miles) notes.push("GPS says you went at least " + gpsMiles.toFixed(1) + " miles.");
    finishNote.textContent = notes.join(" ");
    finishNote.hidden = notes.length === 0;

    openSheet(finishOverlay, finishForm);
};

const closeFinish = () => {
    takeNextAfterFinish = false;
    closeSheet(finishOverlay, finishForm, 320);
};

const readFinishBox = (box) => {
    return box.value.trim() === "" ? NaN : Number(box.value.replace("$", ""));
};

const showResult = (offer) => {
    const grade = gradeOf(offer);
    const drove = Number.isFinite(offer.trip.wait) ? Math.round(offer.minutes - offer.trip.wait) + " min driving, " +
        Math.round(offer.trip.wait) + " min waiting." : "";
    tripResult.hidden = false;
    tripResult.dataset.grade = grade;
    tripResultText.replaceChildren(
        spanLine("trip-result__big", "You kept " + money(offer.keep)),
        spanLine("trip-result__mile", money(offer.perMile) + " a mile, " + (grade === "S" ? "a gold star" : "grade " + grade)),
        spanLine("trip-result__time", drove)
    );
};

const hideResult = () => {
    tripResult.hidden = true;
    tripResultText.replaceChildren();
};

const spanLine = (className, text) => {
    const line = document.createElement("span");
    line.className = className;
    line.textContent = text;
    return line;
};

const saveFinish = (event) => {
    event.preventDefault();
    const trip = currentTrip();
    if (trip === null) {
        closeFinish();
        return;
    }

    const pay = readFinishBox(finishPay);
    const miles = readFinishBox(finishMiles);
    const minutes = readFinishBox(finishMinutes);

    if (!(pay >= 0 && miles > 0 && minutes >= 1) || !Number.isFinite(pay + miles + minutes)) {
        finishProblem.textContent = "Pay, miles and time all need a number.";
        return;
    }

    const driverFixedTime = finishMinutes.value !== minutesFilledIn;
    const offer = finishTrip(trip, {
        pay: pay,
        miles: miles,
        minutes: driverFixedTime || !clockWasBelievable ? minutes : minutesOnTrip(trip) ?? minutes,
        store: finishStore.value.trim(),
        cancelled: finishingAsCancelled,
        timeIsReal: (clockWasBelievable || driverFixedTime) && minutes <= LONGEST_TRIP_MINUTES
    });

    if (offer === null) {
        finishProblem.textContent = "Couldn’t save that. Your phone’s storage might be full.";
        return;
    }

    const takeNext = takeNextAfterFinish;
    closeFinish();
    afterTripChange();

    showResult(offer);

    if (takeNext) startNewTrip();
};

const cancelOrder = () => {
    const trip = currentTrip();
    if (trip === null) return;

    if (trip.drops === 1 || readTrip(trip).finished) {
        openFinish(true);
        return;
    }

    if (!window.confirm("Take one order off this trip?")) return;
    dropOneOrder(trip);
    afterTripChange();
    if (currentTrip()?.endedAt) openFinish(false);
};

const stopTiming = () => {
    const trip = currentTrip();
    if (trip === null) return;
    if (trip.events.length > 0 && !window.confirm("Stop timing this trip? The order stays in your journal.")) return;

    forgetTrip();
    afterTripChange();
};

const startNewTrip = () => {
    const shape = SHAPE_OF_KIND[pickedKind()];
    const offerId = logOffer(true);
    if (offerId === null) return;

    startTrip(offerId, shape);
    rememberSpot("start").then(showTrip);
    showTrip();
    window.scrollTo({ top: 0 });
    tripNextButton.focus({ preventScroll: true });
};

const takeOffer = () => {
    if (!offerCanBeSaved(offerOnScreen)) {
        logOffer(true);
        return;
    }

    const trip = currentTrip();
    hideResult();
    if (trip === null) {
        startNewTrip();
        return;
    }

    const state = readTrip(trip);
    const usesTaps = trip.events.length > 0 || habits.trips.length > 0;
    const justTookIt = minutesBetween(trip.startedAt, new Date().toISOString()) < JUST_TOOK_MINUTES;
    if (!usesTaps && !justTookIt) {
        forgetTrip();
        startNewTrip();
        return;
    }

    stackSameButton.hidden = state.finished || (state.pickedUp > 0 && !state.parked);
    stackOtherButton.hidden = state.finished;
    openSheet(stackOverlay, stackSheet);
};

const closeStack = () => closeSheet(stackOverlay, stackSheet, 320);

const addTypedToTrip = (isOtherStore) => {
    const trip = currentTrip();
    closeStack();
    if (trip === null || offerOnScreen === null) return;

    if (!addToTrip(trip, offerOnScreen, isOtherStore)) {
        window.alert("Couldn’t save that one. Your phone’s storage might be full.");
        return;
    }

    clearForm(false);
    afterTripChange();
    window.scrollTo({ top: 0 });
};

const finishThenTake = () => {
    closeStack();
    const trip = currentTrip();
    if (trip === null) {
        startNewTrip();
        return;
    }

    if (trip.endedAt === null) {
        trip.endedAt = new Date().toISOString();
        trip.forgotToEnd = true;
        saveTrip(trip);
        showTrip();
    }
    openFinish(false);
    takeNextAfterFinish = true;
};

const changeGps = async () => {
    const turnOn = gpsBox.checked;
    saveSettings({ ...loadSettings(), useGps: turnOn });
    gpsHint.textContent = GPS_HINT;

    if (!turnOn) {
        forget(LAST_DROP_STORAGE_KEY);
        const trip = currentTrip();
        if (trip !== null) {
            trip.last = null;
            trip.place = null;
            trip.gpsMiles = 0;
            saveTrip(trip);
        }
        return;
    }

    const { spot, blocked } = await findMe();
    if (blocked) {
        saveSettings({ ...loadSettings(), useGps: false });
        gpsBox.checked = false;
        gpsHint.textContent = "Your phone blocked it. The timer still works fine without GPS.";
    } else if (spot === null) {
        gpsHint.textContent = "Couldn’t find you just now. We’ll try again on your next tap.";
    } else {
        gpsHint.textContent = "GPS is working. It only checks when you tap.";
    }
};

tripNextButton.addEventListener("click", () => tapTrip());
tripOtherButton.addEventListener("click", () => tapTrip("drop"));
tripAnotherButton.addEventListener("click", typeAnotherOrder);
tripSkipButton.addEventListener("click", skipTap);
tripUndoButton.addEventListener("click", undoTap);
tripCancelButton.addEventListener("click", cancelOrder);
tripStopButton.addEventListener("click", stopTiming);
tripStore.addEventListener("change", nameStore);
tripStore.addEventListener("blur", showTrip);
gpsBox.addEventListener("change", changeGps);

finishForm.addEventListener("submit", saveFinish);
finishClose.addEventListener("click", closeFinish);
stackClose.addEventListener("click", closeStack);
stackSameButton.addEventListener("click", () => addTypedToTrip(false));
stackOtherButton.addEventListener("click", () => addTypedToTrip(true));
stackFinishButton.addEventListener("click", finishThenTake);

for (const [overlay, close] of [[finishOverlay, closeFinish], [stackOverlay, closeStack]]) {
    overlay.addEventListener("click", (event) => {
        if (event.target === overlay) close();
    });
    overlay.addEventListener("cancel", (event) => {
        event.preventDefault();
        close();
    });
}

document.addEventListener("visibilitychange", () => {
    if (!document.hidden) showTrip();
});

window.addEventListener("pageshow", (event) => {
    if (event.persisted) showTrip();
});

window.addEventListener("storage", showTrip);
window.setInterval(showTrip, 15000);
showTrip();
