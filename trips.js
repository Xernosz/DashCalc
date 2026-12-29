const TRIP_STORAGE_KEY = "dashcalc-trip";
const LAST_DROP_STORAGE_KEY = "dashcalc-last-drop";
const LONGEST_BREAK_MINUTES = 90;
const LONGEST_TRIP_MINUTES = 180;
const LONGEST_WAIT_MINUTES = 90;
const MINUTES_PER_EXTRA_DROP = 4;
const TRIPS_BEFORE_TRUSTED = 5;
const VISITS_BEFORE_TRUSTED = 2;
const MILES_BEFORE_TRUSTED = 20;
const STARTING_MISS_MINUTES = 6;
const SAME_STORE_MILES = 0.1;
const ROADS_ARE_LONGER = 1.3;
const BLURRY_GPS_METERS = 200;

const minutesBetween = (start, end) => {
    return (Date.parse(end) - Date.parse(start)) / 60000;
};

const storeKey = (name) => {
    return typeof name !== "string" ? "" : name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
};

const milesApart = (from, to) => {
    const radians = Math.PI / 180;
    const halfLat = Math.sin((to.lat - from.lat) * radians / 2);
    const halfLng = Math.sin((to.lng - from.lng) * radians / 2);
    const curve = halfLat ** 2 + Math.cos(from.lat * radians) * Math.cos(to.lat * radians) * halfLng ** 2;
    return 2 * 3958.8 * Math.asin(Math.min(1, Math.sqrt(curve)));
};

const isSpot = (spot) => {
    return Number.isFinite(spot?.lat) && Number.isFinite(spot?.lng);
};

const timedTrips = (offers) => {
    return offers.filter((offer) => offer.took && offer.trip?.counts === true && offer.minutes > 0 && offer.miles > 0);
};

const orderShape = (offer) => {
    return {
        stores: offer.stores ?? 1,
        drops: offer.drops ?? Math.max(1, (offer.stops ?? 2) - 1)
    };
};

const extraDropMinutes = (offer) => {
    return (orderShape(offer).drops - 1) * MINUTES_PER_EXTRA_DROP;
};

const hasWait = (offer) => {
    return Number.isFinite(offer.trip.wait) && offer.trip.wait >= 0;
};

const averageWithStart = (startingValue, startingCount, values) => {
    const total = values.reduce((sum, value) => sum + value, startingValue * startingCount);
    return total / (startingCount + values.length);
};

const learnSpeed = (trips, startingSpeed) => {
    let miles = MILES_BEFORE_TRUSTED;
    let hours = MILES_BEFORE_TRUSTED / startingSpeed;

    for (const offer of trips.filter(hasWait)) {
        const drivingMinutes = offer.minutes - offer.trip.wait - extraDropMinutes(offer);
        if (drivingMinutes < 1) continue;
        miles += offer.miles;
        hours += drivingMinutes / 60;
    }

    return miles / hours;
};

const hasStoreWait = (offer) => hasWait(offer) && orderShape(offer).stores === 1;

const learnStoreWait = (habits, store) => {
    const key = storeKey(store);
    const waits = key === "" ? [] : habits.trips
        .filter((offer) => hasStoreWait(offer) && storeKey(offer.store) === key)
        .map((offer) => offer.trip.wait);

    return {
        visits: waits.length,
        minutes: averageWithStart(habits.car.waitMinutes, VISITS_BEFORE_TRUSTED, waits)
    };
};

const guessFromHabits = (offer, habits) => {
    const driving = offer.miles / habits.car.speedMph * 60;
    const otherWaits = (orderShape(offer).stores - 1) * habits.car.waitMinutes;
    return driving + learnStoreWait(habits, offer.store).minutes + otherWaits + extraDropMinutes(offer);
};

const guessFromApp = (offer, habits) => {
    const extraWait = learnStoreWait(habits, offer.store).minutes - habits.car.waitMinutes;
    return offer.appMinutes * habits.appRunsOver + extraWait;
};

const learnHabits = (offers, car) => {
    const trips = timedTrips(offers);
    const withApp = trips.filter((offer) => offer.appMinutes > 0);
    const waits = trips.filter(hasWait).map((offer) => offer.trip.wait / orderShape(offer).stores);
    const overruns = withApp.map((offer) => Math.min(2, Math.max(0.5, offer.minutes / offer.appMinutes)));

    const habits = {
        trips: trips,
        car: {
            ...car,
            speedMph: learnSpeed(trips, car.speedMph),
            waitMinutes: averageWithStart(car.waitMinutes, TRIPS_BEFORE_TRUSTED, waits)
        },
        appRunsOver: averageWithStart(1, TRIPS_BEFORE_TRUSTED, overruns),
        appTrips: withApp.length
    };

    const averageMiss = (guess) => averageWithStart(STARTING_MISS_MINUTES, TRIPS_BEFORE_TRUSTED,
        withApp.map((offer) => Math.abs(offer.minutes - guess(offer, habits))));
    const habitMiss = averageMiss(guessFromHabits) ** 2;
    const appMiss = averageMiss(guessFromApp) ** 2;
    habits.trustInApp = habitMiss + appMiss > 0 ? habitMiss / (habitMiss + appMiss) : 0.5;

    return habits;
};

const estimateMinutes = (offer, habits) => {
    const fromHabits = guessFromHabits(offer, habits);
    if (!(offer.appMinutes > 0)) return Math.max(fromHabits, SHORTEST_POSSIBLE_TRIP_MINUTES);

    const fromApp = guessFromApp(offer, habits);
    const blended = fromApp * habits.trustInApp + fromHabits * (1 - habits.trustInApp);
    return Math.max(blended, SHORTEST_POSSIBLE_TRIP_MINUTES);
};

const knownStores = (offers) => {
    const stores = new Map();

    for (const offer of offers) {
        const key = storeKey(offer.store);
        if (key === "") continue;
        const store = stores.get(key) ?? { name: offer.store, waits: [], place: null };
        store.name = offer.store;
        if (offer.trip?.counts === true && hasStoreWait(offer)) store.waits.push(offer.trip.wait);
        if (isSpot(offer.trip?.place)) store.place = offer.trip.place;
        stores.set(key, store);
    }

    return [...stores.values()];
};

const storeAtSpot = (spot, offers) => {
    let closest = null;
    let closestMiles = SAME_STORE_MILES;

    for (const store of knownStores(offers)) {
        if (store.place === null) continue;
        const miles = milesApart(spot, store.place);
        if (miles <= closestMiles) {
            closest = store;
            closestMiles = miles;
        }
    }

    return closest;
};

const realShift = (offers) => {
    const trips = offers
        .filter((offer) => offer.took && offer.trip && Number.isFinite(offer.keep) && offer.minutes > 0 &&
            Number.isFinite(Date.parse(offer.trip.startedAt)) && Number.isFinite(Date.parse(offer.trip.endedAt)))
        .sort((a, b) => Date.parse(a.trip.startedAt) - Date.parse(b.trip.startedAt));

    let kept = 0;
    let minutes = 0;
    let betweenMinutes = 0;
    let unpaidMiles = 0;

    trips.forEach((offer, index) => {
        kept += offer.keep;
        minutes += offer.minutes;
        if (index === 0) return;

        const gap = minutesBetween(trips[index - 1].trip.endedAt, offer.trip.startedAt);
        if (gap < 0 || gap > LONGEST_BREAK_MINUTES) return;
        betweenMinutes += gap;

        if (offer.trip.unpaidMiles > 0) {
            unpaidMiles += offer.trip.unpaidMiles;
            kept -= offer.trip.unpaidMiles * costPerMileOf(offer);
        }
    });

    return {
        trips: trips.length,
        betweenMinutes: betweenMinutes,
        unpaidMiles: unpaidMiles,
        hourly: minutes > 0 ? kept / ((minutes + betweenMinutes) / 60) : null
    };
};

const readJson = (key) => {
    try {
        return JSON.parse(readStorage(key));
    } catch {
        return null;
    }
};

const modernTrip = (trip) => {
    if (Array.isArray(trip.events)) return trip;

    const stage = ["driving", "waiting", "delivering", "done"].indexOf(trip.stage);
    const events = [
        { type: "store", at: trip.storeAt ?? null },
        { type: "left", at: trip.foodAt ?? null },
        { type: "drop", at: trip.endedAt ?? null }
    ];

    return {
        v: 2, offerId: trip.offerId, startedAt: trip.startedAt, endedAt: trip.endedAt ?? null,
        stores: 1, drops: 1, events: events.slice(0, Math.max(0, stage)),
        last: null, place: null, gpsMiles: 0, unpaidMiles: trip.unpaidMiles ?? 0
    };
};

const currentTrip = () => {
    const trip = readJson(TRIP_STORAGE_KEY);
    if (trip === null || typeof trip !== "object" || typeof trip.offerId !== "string") return null;

    const offer = offersNotDeleted().find((offer) => offer.id === trip.offerId);
    return offer === undefined ? null : { ...modernTrip(trip), offer: offer };
};

const saveTrip = ({ offer, ...trip }) => {
    return writeStorage(TRIP_STORAGE_KEY, JSON.stringify(trip));
};

const startTrip = (offerId, shape) => {
    return writeStorage(TRIP_STORAGE_KEY, JSON.stringify({
        v: 2, offerId: offerId, startedAt: new Date().toISOString(), endedAt: null,
        stores: shape.stores, drops: shape.drops, events: [],
        last: null, place: null, gpsMiles: 0, unpaidMiles: 0
    }));
};

const readTrip = (trip) => {
    const moves = trip.events.filter((event) => ["store", "left", "drop"].includes(event.type));
    const now = new Date().toISOString();
    const parked = moves.at(-1)?.type === "store";
    const pickedUp = moves.filter((event) => event.type === "left").length;
    const dropped = moves.filter((event) => event.type === "drop").length;
    let parkedMinutes = 0;
    let knowsEveryWait = pickedUp > 0;

    moves.forEach((event, index) => {
        if (event.type !== "store") return;
        const leftAt = index === moves.length - 1 ? trip.endedAt ?? now : moves[index + 1].at;
        if (event.at && leftAt) parkedMinutes += Math.max(0, minutesBetween(event.at, leftAt));
        else knowsEveryWait = false;
    });

    const total = Math.max(0, minutesBetween(trip.startedAt, trip.endedAt ?? now));
    const storesLeft = Math.max(0, trip.stores - pickedUp);
    const dropsLeft = Math.max(0, trip.drops - dropped);

    return {
        parked: parked,
        pickedUp: pickedUp,
        dropped: dropped,
        storesLeft: storesLeft,
        dropsLeft: dropsLeft,
        parkedMinutes: parkedMinutes,
        drivingMinutes: Math.max(0, total - parkedMinutes),
        knowsEveryWait: knowsEveryWait,
        finished: trip.endedAt !== null,
        next: parked ? "left" : storesLeft > 0 ? "store" : "drop"
    };
};

const addTripEvent = (trip, type, at) => {
    trip.events.push({ type: type, at: at });
    if (type === "drop" && trip.events.filter((event) => event.type === "drop").length >= trip.drops) trip.endedAt = at;
};

const forgetTrip = () => forget(TRIP_STORAGE_KEY);

const forgetOldDrop = () => {
    const drop = readJson(LAST_DROP_STORAGE_KEY);
    if (drop === null) return null;

    const age = minutesBetween(drop.at, new Date().toISOString());
    if (isSpot(drop) && age >= 0 && age <= LONGEST_BREAK_MINUTES) return drop;

    forget(LAST_DROP_STORAGE_KEY);
    return null;
};

const findMe = () => {
    return new Promise((resolve) => {
        if (!navigator.geolocation) {
            resolve({ spot: null, blocked: true });
            return;
        }

        navigator.geolocation.getCurrentPosition(
            ({ coords }) => resolve({
                spot: coords.accuracy <= BLURRY_GPS_METERS ? { lat: coords.latitude, lng: coords.longitude } : null,
                blocked: false
            }),
            (problem) => resolve({ spot: null, blocked: problem.code === problem.PERMISSION_DENIED }),
            { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
        );
    });
};

const roundedSpot = (spot) => {
    return { lat: Number(spot.lat.toFixed(4)), lng: Number(spot.lng.toFixed(4)) };
};

const rememberSpot = async (type) => {
    if (practicing || loadSettings().useGps !== true) return;

    const before = currentTrip();
    const eventAt = before?.events.at(-1)?.at;
    const drop = type === "start" ? forgetOldDrop() : null;
    if (type === "start") forget(LAST_DROP_STORAGE_KEY);

    const { spot } = await findMe();
    if (spot === null || before === null || loadSettings().useGps !== true) return;

    const trip = currentTrip();
    const isSameTrip = trip !== null && trip.offerId === before.offerId;
    const event = isSameTrip ? trip.events.find((event) => event.type === type && event.at === eventAt) : undefined;
    const wasUndone = isSameTrip && type !== "start" && event === undefined;
    if (wasUndone) return;

    if (type === "drop" && before.endedAt !== null) {
        writeStorage(LAST_DROP_STORAGE_KEY, JSON.stringify({ v: 1, at: before.endedAt, lat: spot.lat, lng: spot.lng }));
    }

    if (!isSameTrip) return;

    if (drop !== null) trip.unpaidMiles = milesApart(drop, spot) * ROADS_ARE_LONGER;
    if (event !== undefined && isSpot(trip.last)) {
        event.leg = milesApart(trip.last, spot);
        trip.gpsMiles += event.leg;
    }

    trip.last = trip.endedAt === null ? spot : null;
    const isFirstStore = type === "store" && trip.events.filter((event) => event.type === "store").length === 1;
    if (isFirstStore) trip.place = roundedSpot(spot);
    saveTrip(trip);

    if (isFirstStore && storeKey(trip.offer.store) === "") {
        const store = storeAtSpot(spot, offersNotDeleted());
        if (store !== null) nameTripStore(trip.offerId, store.name);
    }
};

const nameTripStore = (offerId, name) => {
    const offers = loadOffers();
    const offer = offers.find((offer) => offer.id === offerId);
    if (offer === undefined) return;
    offer.store = name;
    saveOffers(offers);
};

const minutesOnTrip = (trip) => {
    const minutes = minutesBetween(trip.startedAt, trip.endedAt ?? new Date().toISOString());
    return minutes >= 1 && minutes <= LONGEST_TRIP_MINUTES ? minutes : null;
};

const toCents = (number) => Math.round(number * 100) / 100;

const changeTripOffer = (trip, change) => {
    const settings = loadSettings();
    const offers = loadOffers();
    const offer = offers.find((offer) => offer.id === trip.offerId);
    if (offer === undefined || !carIsSetUp(settings)) return false;

    const pay = Math.max(0, toCents(offer.pay + change.pay));
    const miles = Math.max(0.1, toCents(offer.miles + change.miles));
    const minutes = Math.max(offer.minutes + change.minutes, SHORTEST_POSSIBLE_TRIP_MINUTES);
    repriceOffer(offer, { pay: pay, miles: miles }, minutes, settings);
    offer.stores = trip.stores;
    offer.drops = trip.drops;
    offer.appMinutes = change.appMinutes;
    return saveOffers(offers);
};

const addToTrip = (trip, extra, isOtherStore) => {
    const event = {
        type: "add", at: new Date().toISOString(), pay: extra.pay, miles: extra.miles, minutes: extra.minutes,
        stores: isOtherStore ? 1 : 0, appMinutesBefore: trip.offer.appMinutes ?? null
    };
    trip.stores += event.stores;
    trip.drops += 1;
    trip.events.push(event);
    return changeTripOffer(trip, { ...event, appMinutes: null }) && saveTrip(trip);
};

const dropOneOrder = (trip) => {
    const { storesLeft, parked } = readTrip(trip);
    const storesAhead = parked ? storesLeft - 1 : storesLeft;
    const event = { type: "cancel", at: new Date().toISOString(), stores: storesAhead > 0 && trip.stores > 1 ? 1 : 0 };
    trip.stores -= event.stores;
    trip.drops -= 1;
    trip.events.push(event);
    if (readTrip(trip).dropsLeft === 0) trip.endedAt = event.at;
    return changeTripOffer(trip, { pay: 0, miles: 0, minutes: 0, appMinutes: null }) && saveTrip(trip);
};

const undoTripEvent = (trip) => {
    const event = trip.events.pop();
    trip.endedAt = null;
    delete trip.forgotToEnd;

    if (event.type === "add") {
        trip.stores -= event.stores;
        trip.drops -= 1;
        changeTripOffer(trip, { pay: -event.pay, miles: -event.miles, minutes: -event.minutes, appMinutes: event.appMinutesBefore });
    } else if (event.type === "cancel") {
        trip.stores += event.stores;
        trip.drops += 1;
        changeTripOffer(trip, { pay: 0, miles: 0, minutes: 0, appMinutes: trip.offer.appMinutes ?? null });
    } else {
        trip.gpsMiles = Math.max(0, trip.gpsMiles - (event.leg ?? 0));
        trip.last = null;
        if (event.type === "drop") forget(LAST_DROP_STORAGE_KEY);
    }

    return saveTrip(trip);
};

const finishTrip = (trip, numbers) => {
    const settings = loadSettings();
    const offers = loadOffers();
    const offer = offers.find((offer) => offer.id === trip.offerId);
    if (offer === undefined || !carIsSetUp(settings)) return null;

    const state = readTrip(trip);
    const longestWait = LONGEST_WAIT_MINUTES * trip.stores;
    const waitMakesSense = state.knowsEveryWait && state.parkedMinutes <= longestWait && state.parkedMinutes < numbers.minutes;
    const wasChanged = trip.events.some((event) => event.type === "cancel");

    repriceOffer(offer, { pay: numbers.pay, miles: numbers.miles }, numbers.minutes, settings);
    offer.store = numbers.store;
    offer.stores = trip.stores;
    offer.drops = trip.drops;
    offer.trip = {
        startedAt: trip.startedAt,
        endedAt: new Date(Date.parse(trip.startedAt) + numbers.minutes * 60000).toISOString(),
        wait: waitMakesSense ? state.parkedMinutes : null,
        unpaidMiles: trip.unpaidMiles,
        cancelled: numbers.cancelled,
        counts: !numbers.cancelled && !wasChanged && numbers.timeIsReal
    };
    if (isSpot(trip.place) && trip.stores === 1) offer.trip.place = trip.place;

    if (!saveOffers(offers)) return null;
    forgetTrip();
    return offer;
};

const forgetOldTrip = () => {
    const trip = currentTrip();
    if (trip === null) {
        forgetTrip();
        return;
    }

    if (minutesBetween(trip.startedAt, new Date().toISOString()) > LONGEST_TRIP_MINUTES) {
        trip.last = null;
        saveTrip(trip);
    }
};

forgetOldDrop();
forgetOldTrip();
