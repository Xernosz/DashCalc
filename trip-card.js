const tripCard = document.getElementById("trip");
const tripTitle = document.getElementById("trip-title");
const tripClock = document.getElementById("trip-clock");
const tripStops = document.querySelectorAll("#trip-route .route__stop");
const tripNextButton = document.getElementById("trip-next");
const tripUndoButton = document.getElementById("trip-undo");
const tripSkipButton = document.getElementById("trip-skip");
const tripCancelButton = document.getElementById("trip-cancel");
const tripStopButton = document.getElementById("trip-stop");
const tripResult = document.getElementById("trip-result");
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
const stackAddButton = document.getElementById("stack-add");
const stackFinishButton = document.getElementById("stack-finish");

const STAGES = [
    { name: "driving", button: "I’m at the store", time: "storeAt", stop: "store" },
    { name: "waiting", button: "I got the food", time: "foodAt", stop: "food" },
    { name: "delivering", button: "Delivered", time: "endedAt", stop: "end" },
    { name: "done", button: "Save this trip", time: null, stop: null }
];

const TIME_OF_STOP = { start: "startedAt", store: "storeAt", food: "foodAt", end: "endedAt" };
const GPS_HINT = gpsHint.textContent;
const CLOCK_FORMAT = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

const stageNumber = (trip) => STAGES.findIndex((stage) => stage.name === trip.stage);

const showClock = (trip) => {
    const minutes = minutesBetween(trip.startedAt, trip.endedAt ?? new Date().toISOString());
    tripClock.textContent = Math.max(0, Math.floor(minutes)) + " min";
};

const showTrip = () => {
    let trip = currentTrip();
    if (trip !== null && trip.stage === "driving" && minutesBetween(trip.startedAt, new Date().toISOString()) > LONGEST_TRIP_MINUTES) {
        forgetTrip();
        trip = null;
    }

    tripCard.hidden = trip === null;
    if (trip === null) return;

    const now = stageNumber(trip);
    tripTitle.textContent = trip.offer.store || "On a trip";
    tripNextButton.textContent = STAGES[now].button;
    tripSkipButton.hidden = now > 1;
    gpsBox.checked = loadSettings().useGps === true;

    tripStops.forEach((stop, index) => {
        const time = trip[TIME_OF_STOP[stop.dataset.stop]];
        const isPast = index <= now;
        stop.dataset.state = time ? "done" : isPast ? "missed" : index === now + 1 ? "next" : "later";
        stop.querySelector(".route__time").textContent = time ? CLOCK_FORMAT.format(new Date(time)) : isPast ? "missed" : "";
        if (index === now + 1) stop.setAttribute("aria-current", "step");
        else stop.removeAttribute("aria-current");
    });

    showClock(trip);
};

const moveTrip = (wasMissed) => {
    const trip = currentTrip();
    if (trip === null) return;

    const stage = STAGES[stageNumber(trip)];
    if (stage.name === "done") {
        openFinish(false);
        return;
    }

    if (!wasMissed) trip[stage.time] = new Date().toISOString();
    trip.stage = STAGES[stageNumber(trip) + 1].name;

    if (!saveTrip(trip)) {
        window.alert("Couldn’t save that tap. Your phone’s storage might be full.");
        return;
    }

    if (!wasMissed && stage.stop !== "food") rememberSpot(stage.stop).then(showTrip);
    showTrip();
    if (stage.name === "delivering") openFinish(false);
};

const undoTap = () => {
    const trip = currentTrip();
    if (trip === null) return;

    const now = stageNumber(trip);
    if (now === 0) {
        deleteOffer(trip.offerId);
        forgetTrip();
        afterTripChange();
        return;
    }

    const stage = STAGES[now - 1];
    trip[stage.time] = null;
    trip.stage = stage.name;
    delete trip.spots[stage.stop];
    if (stage.stop === "end") delete trip.gpsMiles;
    delete trip.forgotToEnd;
    if (stage.stop === "end") forget(LAST_DROP_STORAGE_KEY);
    saveTrip(trip);
    showTrip();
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

    tripResult.dataset.grade = offer.grade;
    tripResult.textContent = "That one really paid " + money(offer.hourly) + " an hour. " +
        (offer.grade === "S" ? "That’s a gold star." : "That’s " + (offer.grade === "A" || offer.grade === "F" ? "an " : "a ") + offer.grade + ".");

    if (takeNext) startNewTrip();
};

const cancelOrder = () => openFinish(true);

const stopTiming = () => {
    const trip = currentTrip();
    if (trip === null) return;
    if (trip.stage !== "driving" && !window.confirm("Stop timing this trip? The order stays in your journal.")) return;

    forgetTrip();
    showTrip();
};

const startNewTrip = () => {
    const offerId = logOffer(true);
    if (offerId === null) return;

    startTrip(offerId);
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
    const usesTaps = habits.trips.length > 0;
    tripResult.textContent = "";

    if (trip !== null && (trip.stage !== "driving" || usesTaps)) {
        openSheet(stackOverlay, stackSheet);
        return;
    }

    startNewTrip();
};

const closeStack = () => closeSheet(stackOverlay, stackSheet, 320);

const addTypedToTrip = () => {
    const trip = currentTrip();
    closeStack();
    if (trip === null || offerOnScreen === null) return;

    if (!addToTrip(trip, offerOnScreen)) {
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

    if (trip.stage !== "done") {
        trip.stage = "done";
        trip.forgotToEnd = true;
        trip.endedAt = new Date().toISOString();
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
            trip.spots = {};
            delete trip.gpsMiles;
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

tripNextButton.addEventListener("click", () => moveTrip(false));
tripSkipButton.addEventListener("click", () => moveTrip(true));
tripUndoButton.addEventListener("click", undoTap);
tripCancelButton.addEventListener("click", cancelOrder);
tripStopButton.addEventListener("click", stopTiming);
gpsBox.addEventListener("change", changeGps);

finishForm.addEventListener("submit", saveFinish);
finishClose.addEventListener("click", closeFinish);
stackClose.addEventListener("click", closeStack);
stackAddButton.addEventListener("click", addTypedToTrip);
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
