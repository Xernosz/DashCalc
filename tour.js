const PRACTICE_SEEN_KEY = "dashcalc-seen-practice";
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

const lessonsOverlay = document.getElementById("lessons-overlay");
const lessonsSheet = document.getElementById("lessons");
const lessonsClose = document.getElementById("lessons-close");
const lessonList = document.getElementById("lesson-list");

const typeOffer = (pay, miles, store) => {
    payBox.value = pay;
    milesBox.value = miles;
    storeBox.value = store;
    updateVerdict();
};

const LESSONS = [
    {
        name: "One order",
        about: "From the offer to the drop-off",
        setUp: () => typeOffer("18.60", "9.7", "La Patrona"),
        steps: [
            { spot: "#offer-basics", text: "An offer pops up. Type the pay and the miles. That’s all you need." },
            { spot: "#verdict-body .cluster__top", text: "This is what you keep for every mile, after gas, wear and taxes. The grade goes by that." },
            { spot: "#order-kind", text: "Leave this on 1 order unless DoorDash gives you two at once." },
            { spot: "#btn-take", tap: true, text: "Take it on DoorDash first, then tap Take it here." },
            { spot: "#trip-next", tap: true, minutesLater: 8, text: "Drive to the store and park. Car off, then tap this." },
            { spot: "#trip-clocks", text: "See how the driving clock stopped? Waiting on food never hurts your grade." },
            { spot: "#trip-next", tap: true, minutesLater: 14, text: "Got the food? Tap before you pull out." },
            { spot: "#trip-next", tap: true, minutesLater: 19, text: "Dropped it off? Last tap." },
            { spot: "#finish-pay-box", text: "If the tip was different, put in what you really got." },
            { spot: "#finish-save", tap: true, text: "Miles and time are filled in. Tap Save trip." },
            { spot: "#trip-result", text: "That’s what you really kept. Turn the car off while you wait for the next one." }
        ]
    },
    {
        name: "Two orders at once",
        about: "Same store, or two different ones",
        setUp: () => typeOffer("24.50", "8.4", ""),
        steps: [
            { spot: "#order-kind", text: "2, same store is one stop with two bags. 2 stores means two pickups." },
            { spot: "label[for=kind-two]", tap: true, text: "This one has two pickups. Tap 2 stores." },
            { spot: "#btn-take", tap: true, text: "Now take it." },
            { spot: "#trip-route", text: "Every stop is lined up for you. You just keep tapping the red button." },
            { spot: "#trip-next", tap: true, minutesLater: 6, text: "You’re at the first store." },
            { spot: "#trip-next", tap: true, minutesLater: 5, text: "Got the first bag." },
            { spot: "#trip-other", text: "Dropping one off before the second store? Use this one instead." },
            { spot: "#trip-next", tap: true, minutesLater: 4, text: "You’re at the second store." },
            { spot: "#trip-next", tap: true, minutesLater: 6, text: "Got the second bag." },
            { spot: "#trip-next", tap: true, minutesLater: 8, text: "Dropped off the first one." },
            { spot: "#trip-next", tap: true, minutesLater: 7, text: "And the second. That ends the trip." },
            { spot: "#finish-save", tap: true, text: "Put in the pay for both together, then save." },
            { spot: "#trip-result", text: "Both orders count as one trip, so the miles don’t get counted twice." }
        ]
    },
    {
        name: "Another order pops up",
        about: "DoorDash adds one while you’re driving",
        setUp: () => {
            typeOffer("11.25", "4.6", "Taco Bell");
            startNewTrip();
            tapTrip();
            tapTrip();
            ageTrip(12);
        },
        steps: [
            { spot: "#trip-route", text: "You’ve got the food and you’re driving. Then DoorDash offers you another one." },
            { spot: "#trip-another", tap: true, text: "Pull over when it’s safe, then tap this." },
            { spot: "#offer-basics", before: () => typeOffer("6.50", "2.1", ""), text: "Type only what the new one adds: the extra pay and the extra miles." },
            { spot: "#verdict-body .cluster__top", text: "This grade is just for the new one. A bad add-on is still a bad order." },
            { spot: "#btn-take", tap: true, text: "This one’s good. Take it." },
            { spot: "#stack-other", tap: true, text: "It’s from a different store, so tap this." },
            { spot: "#trip-route", text: "The new stops got added to the line. Keep tapping like normal." }
        ]
    },
    {
        name: "When something goes wrong",
        about: "Wrong taps, missed taps, cancelled orders",
        setUp: () => {
            typeOffer("9.75", "3.8", "Wendy’s");
            startNewTrip();
            tapTrip();
            ageTrip(7);
        },
        steps: [
            { spot: "#trip-undo", text: "Hit the wrong button? Undo takes back your last tap." },
            { spot: "#trip-skip", text: "Forgot to tap at the store? This skips it, so the clock doesn’t learn a wrong wait." },
            { spot: "#trip-cancel", text: "Order got cancelled? Put in whatever they still paid you." },
            { spot: "#trip-stop", text: "Don’t want to time this one? The X stops the clock. The order stays in your Journal." }
        ]
    }
];

const LESSON_LINK = { "#practice": 0, "#lessons": null };

let lessonNow = 0;
let tourSteps = LESSONS[0].steps;

const earlier = (time, minutes) => {
    return time ? new Date(Date.parse(time) - minutes * 60000).toISOString() : time;
};

const ageTrip = (minutes) => {
    const trip = currentTrip();
    if (trip === null) return;

    trip.startedAt = earlier(trip.startedAt, minutes);
    for (const event of trip.events) event.at = earlier(event.at, minutes);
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
    const box = document.querySelector(tourSteps[tourStep].spot).getBoundingClientRect();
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
    const step = tourSteps[tourStep];
    const spot = document.querySelector(step.spot);
    const isLast = tourStep === tourSteps.length - 1;
    const openDialog = spot.closest("dialog");

    (openDialog ?? document.body).append(tour);
    if (step.minutesLater) ageTrip(step.minutesLater);
    if (step.before) step.before();

    tourText.textContent = step.text;
    tourCount.textContent = tourStep + 1 + " of " + tourSteps.length;
    tourNextButton.hidden = step.tap === true;
    tourNextButton.textContent = isLast ? "Got it" : "Next";
    tourQuitButton.textContent = isLast ? "Next lesson" : "Quit";
    tourQuitButton.hidden = isLast && lessonNow === LESSONS.length - 1;
    tour.classList.toggle("tour--look", step.tap !== true);
    tour.hidden = false;

    bringIntoView(spot);
    (step.tap ? spot : tourNextButton).focus({ preventScroll: true });
};

const nextTourStep = () => {
    if (tourStep === tourSteps.length - 1) {
        endPractice();
        return;
    }

    tourStep += 1;
    showTourStep();
};

const startPractice = (lesson) => {
    if (practicing || !carIsSetUp(loadSettings())) return;

    practiceInvite.hidden = true;
    practicing = true;
    clearPractice();
    hideResult();
    clearForm(false);
    afterTripChange();

    lessonNow = lesson;
    tourSteps = LESSONS[lesson].steps;
    LESSONS[lesson].setUp();

    tourStep = 0;
    showTourStep();
    drawTour();
};

const endPractice = () => {
    if (!practicing) return;

    cancelAnimationFrame(tourFrame);
    tour.hidden = true;
    document.body.append(tour);
    takeNextAfterFinish = false;
    for (const overlay of [finishOverlay, stackOverlay]) {
        if (overlay.open) overlay.close();
    }

    clearPractice();
    practicing = false;
    writeStorage(PRACTICE_SEEN_KEY, "1");
    hideResult();
    clearForm(false);
    afterTripChange();
    window.scrollTo({ top: 0 });
};

const quitOrGoOn = () => {
    const wantsNextLesson = tourStep === tourSteps.length - 1;
    const nextLesson = lessonNow + 1;
    endPractice();
    if (wantsNextLesson) startPractice(nextLesson);
};

const closeLessons = () => closeSheet(lessonsOverlay, lessonsSheet, 320);

const openLessons = () => {
    if (!carIsSetUp(loadSettings())) return;
    openSheet(lessonsOverlay, lessonsSheet);
};

lessonList.append(...LESSONS.map((lesson, index) => {
    const button = document.createElement("button");
    button.className = "lesson";
    button.type = "button";
    const about = document.createElement("small");
    about.textContent = lesson.about;
    const name = document.createElement("span");
    name.append(lesson.name, about);
    button.append(name);
    button.addEventListener("click", () => {
        window.clearTimeout(sheetCloseTimers.get(lessonsOverlay));
        lessonsOverlay.close();
        startPractice(index);
    });
    return button;
}));

const showPracticeInvite = () => {
    practiceInvite.hidden = !carIsSetUp(loadSettings()) || readStorage(PRACTICE_SEEN_KEY) !== null;
};

document.addEventListener("click", (event) => {
    if (!practicing || tour.hidden || !tourSteps[tourStep].tap) return;
    if (event.target.closest(tourSteps[tourStep].spot) === null) return;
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
        const step = tourSteps[tourStep];
        const main = step.tap ? document.querySelector(step.spot) : tourNextButton;
        (document.activeElement === main && !tourQuitButton.hidden ? tourQuitButton : main).focus();
    }
}, true);

tourNextButton.addEventListener("click", nextTourStep);
tourQuitButton.addEventListener("click", quitOrGoOn);
practiceStartButton.addEventListener("click", () => startPractice(0));
practiceAgainButton.addEventListener("click", openLessons);
lessonsClose.addEventListener("click", closeLessons);
lessonsOverlay.addEventListener("click", (event) => {
    if (event.target === lessonsOverlay) closeLessons();
});
lessonsOverlay.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeLessons();
});
practiceSkipButton.addEventListener("click", () => {
    writeStorage(PRACTICE_SEEN_KEY, "1");
    practiceInvite.hidden = true;
});

clearPractice();
showPracticeInvite();

if (Object.hasOwn(LESSON_LINK, location.hash)) {
    const lesson = LESSON_LINK[location.hash];
    history.replaceState(null, "", location.pathname);
    if (lesson === null) openLessons();
    else startPractice(lesson);
}
