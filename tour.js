const PRACTICE_SEEN_KEY = "dashcalc-seen-practice";
const PRACTICE_LINK = "#practice";
const SHEET_MOVES_MS = 360;
const BUBBLE_GAP = 14;
const LIGHT_MARGIN = 6;

const practiceInvite = document.getElementById("practice-invite");
const practiceStartButton = document.getElementById("practice-start");
const practiceSkipButton = document.getElementById("practice-skip");
const practiceAgainButton = document.getElementById("practice-again");
const tour = document.getElementById("tour");
const tourLight = document.getElementById("tour-light");
const tourBubble = document.getElementById("tour-bubble");
const tourText = document.getElementById("tour-text");
const tourCount = document.getElementById("tour-count");
const tourNextButton = document.getElementById("tour-next");
const tourQuitButton = document.getElementById("tour-quit");
const tourShades = document.querySelectorAll(".tour__shade");

const TOUR_STEPS = [
    { spot: "#offer-basics", text: "Here’s a practice order. Pay and miles are all you have to type." },
    { spot: "#offer-extras", text: "These are optional. Add the store and we’ll learn how long it makes you wait." },
    { spot: "#btn-take", tap: true, text: "This one’s worth it. Tap Take it." },
    { spot: "#trip-next", tap: true, minutesLater: 8, text: "You park at the store. Tap this." },
    { spot: "#trip-next", tap: true, minutesLater: 14, text: "Food’s in your hand. Tap again." },
    { spot: "#trip-next", tap: true, minutesLater: 19, text: "You dropped it off. Last tap." },
    { spot: "#finish-pay-box", text: "Tip came out different? Put in what you really got." },
    { spot: "#finish-save", tap: true, text: "The time’s already filled in. Tap Save trip." },
    { spot: "#trip-result", text: "That’s what it really paid. The more orders you time, the better our guesses get." }
];

let tourStep = 0;
let tourFrame = null;

const ageTrip = (minutes) => {
    const trip = currentTrip();
    if (trip === null) return;

    for (const time of Object.values(TIME_OF_STOP)) {
        if (trip[time]) trip[time] = new Date(Date.parse(trip[time]) - minutes * 60000).toISOString();
    }

    saveTrip(trip);
    showTrip();
};

const bringIntoView = (spot) => {
    if (spot.closest(".dock")) return;
    const box = spot.getBoundingClientRect();
    if (box.top < 80 || box.bottom > window.innerHeight - 90) spot.scrollIntoView({ block: "center" });
};

const placeShade = (shade, left, top, width, height) => {
    shade.style.left = left + "px";
    shade.style.top = top + "px";
    shade.style.width = Math.max(0, width) + "px";
    shade.style.height = Math.max(0, height) + "px";
};

const drawTour = () => {
    const box = document.querySelector(TOUR_STEPS[tourStep].spot).getBoundingClientRect();
    const screenWidth = document.documentElement.clientWidth;
    const screenHeight = window.innerHeight;
    const left = Math.max(0, box.left - LIGHT_MARGIN);
    const top = Math.max(0, box.top - LIGHT_MARGIN);
    const right = Math.min(screenWidth, box.right + LIGHT_MARGIN);
    const bottom = Math.min(screenHeight, box.bottom + LIGHT_MARGIN);

    placeShade(tourShades[0], 0, 0, screenWidth, top);
    placeShade(tourShades[1], 0, bottom, screenWidth, screenHeight - bottom);
    placeShade(tourShades[2], 0, top, left, bottom - top);
    placeShade(tourShades[3], right, top, screenWidth - right, bottom - top);
    placeShade(tourLight, left, top, right - left, bottom - top);

    const bubbleHeight = tourBubble.offsetHeight;
    const fitsBelow = bottom + BUBBLE_GAP + bubbleHeight < screenHeight;
    const bubbleTop = fitsBelow ? bottom + BUBBLE_GAP : Math.max(8, top - BUBBLE_GAP - bubbleHeight);
    const middle = (left + right) / 2;
    const bubbleLeft = Math.min(Math.max(12, middle - tourBubble.offsetWidth / 2), screenWidth - tourBubble.offsetWidth - 12);

    tourBubble.style.top = bubbleTop + "px";
    tourBubble.style.left = bubbleLeft + "px";
    tourBubble.style.setProperty("--point", middle - bubbleLeft + "px");
    tourBubble.dataset.side = fitsBelow ? "below" : "above";

    tourFrame = requestAnimationFrame(drawTour);
};

const showTourStep = () => {
    const step = TOUR_STEPS[tourStep];
    const spot = document.querySelector(step.spot);
    const openDialog = spot.closest("dialog");

    (openDialog ?? document.body).append(tour);
    if (step.minutesLater) ageTrip(step.minutesLater);

    tourText.textContent = step.text;
    tourCount.textContent = tourStep + 1 + " of " + TOUR_STEPS.length;
    tourNextButton.hidden = step.tap === true;
    tourNextButton.textContent = tourStep === TOUR_STEPS.length - 1 ? "Got it" : "Next";
    tourQuitButton.hidden = tourStep === TOUR_STEPS.length - 1;
    tour.classList.toggle("tour--look", step.tap !== true);
    tour.hidden = false;

    bringIntoView(spot);
    (step.tap ? spot : tourNextButton).focus({ preventScroll: true });
};

const nextTourStep = () => {
    if (tourStep === TOUR_STEPS.length - 1) {
        endPractice();
        return;
    }

    tourStep += 1;
    showTourStep();
};

const startPractice = () => {
    if (practicing || !carIsSetUp(loadSettings())) return;

    practiceInvite.hidden = true;
    practicing = true;
    clearPractice();
    clearForm(false);
    tripResult.textContent = "";
    afterTripChange();

    payBox.value = "18.60";
    milesBox.value = "9.7";
    appMinutesBox.value = "29";
    storeBox.value = "La Patrona";
    updateVerdict();

    tourStep = 0;
    showTourStep();
    drawTour();
};

const endPractice = () => {
    if (!practicing) return;

    cancelAnimationFrame(tourFrame);
    tour.hidden = true;
    document.body.append(tour);
    if (finishOverlay.open) closeFinish();

    clearPractice();
    practicing = false;
    writeStorage(PRACTICE_SEEN_KEY, "1");
    tripResult.textContent = "";
    clearForm(false);
    afterTripChange();
    window.scrollTo({ top: 0 });
};

const showPracticeInvite = () => {
    practiceInvite.hidden = !carIsSetUp(loadSettings()) || readStorage(PRACTICE_SEEN_KEY) !== null;
};

document.addEventListener("click", (event) => {
    if (!practicing || !TOUR_STEPS[tourStep].tap) return;
    if (event.target.closest(TOUR_STEPS[tourStep].spot) === null) return;
    window.setTimeout(() => {
        if (practicing) nextTourStep();
    }, SHEET_MOVES_MS);
    tour.hidden = true;
});

document.addEventListener("keydown", (event) => {
    if (!practicing) return;

    if (event.key === "Escape") {
        event.preventDefault();
        endPractice();
    } else if (event.key === "Tab") {
        event.preventDefault();
        const step = TOUR_STEPS[tourStep];
        const main = step.tap ? document.querySelector(step.spot) : tourNextButton;
        (document.activeElement === main && !tourQuitButton.hidden ? tourQuitButton : main).focus();
    }
}, true);

tourNextButton.addEventListener("click", nextTourStep);
tourQuitButton.addEventListener("click", endPractice);
practiceStartButton.addEventListener("click", startPractice);
practiceAgainButton.addEventListener("click", startPractice);
practiceSkipButton.addEventListener("click", () => {
    writeStorage(PRACTICE_SEEN_KEY, "1");
    practiceInvite.hidden = true;
});

clearPractice();
showPracticeInvite();

if (location.hash === PRACTICE_LINK) {
    history.replaceState(null, "", location.pathname);
    startPractice();
}
