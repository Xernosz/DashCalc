const TRIP_STORAGE_KEY = "dashcalc-trip";
const LAST_DROP_STORAGE_KEY = "dashcalc-last-drop";
const LONGEST_BREAK_MINUTES = 90;
const LONGEST_TRIP_MINUTES = 180;
const LONGEST_WAIT_MINUTES = 90;
const MINUTES_PER_EXTRA_STOP = 4;
const NORMAL_STOPS = 2;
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
        const extraStops = Math.max(0, (offer.stops ?? NORMAL_STOPS) - NORMAL_STOPS);
        const drivingMinutes = offer.minutes - offer.trip.wait - extraStops * MINUTES_PER_EXTRA_STOP;
        if (drivingMinutes < 1) continue;
        miles += offer.miles;
        hours += drivingMinutes / 60;
    }

    return miles / hours;
};

const learnStoreWait = (habits, store) => {
    const key = storeKey(store);
    const waits = key === "" ? [] : habits.trips
        .filter((offer) => hasWait(offer) && storeKey(offer.store) === key)
        .map((offer) => offer.trip.wait);

    return {
        visits: waits.length,
        minutes: averageWithStart(habits.car.waitMinutes, VISITS_BEFORE_TRUSTED, waits)
    };
};

const guessFromHabits = (offer, habits) => {
    const extraStops = Math.max(0, (offer.stops ?? NORMAL_STOPS) - NORMAL_STOPS);
    const driving = offer.miles / habits.car.speedMph * 60;
    return driving + learnStoreWait(habits, offer.store).minutes + extraStops * MINUTES_PER_EXTRA_STOP;
};

const guessFromApp = (offer, habits) => {
    const extraWait = learnStoreWait(habits, offer.store).minutes - habits.car.waitMinutes;
    return offer.appMinutes * habits.appRunsOver + extraWait;
};

const learnHabits = (offers, car) => {
    const trips = timedTrips(offers);
    const withApp = trips.filter((offer) => offer.appMinutes > 0);
    const waits = trips.filter(hasWait).map((offer) => offer.trip.wait);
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
        if (offer.trip?.counts === true && hasWait(offer)) store.waits.push(offer.trip.wait);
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
            kept -= offer.trip.unpaidMiles * (offer.gas + offer.wear) / milesDriven(offer.miles, offer.farTrip);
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

const currentTrip = () => {
    const trip = readJson(TRIP_STORAGE_KEY);
    if (trip === null || typeof trip !== "object" || typeof trip.offerId !== "string") return null;

    const offer = offersNotDeleted().find((offer) => offer.id === trip.offerId);
    return offer === undefined ? null : { ...trip, offer: offer };
};

const saveTrip = ({ offer, ...trip }) => {
    return writeStorage(TRIP_STORAGE_KEY, JSON.stringify(trip));
};

const startTrip = (offerId) => {
    return writeStorage(TRIP_STORAGE_KEY, JSON.stringify({
        v: 1, offerId: offerId, stage: "driving", startedAt: new Date().toISOString(),
        storeAt: null, foodAt: null, endedAt: null, addOns: 0, unpaidMiles: 0, spots: {}
    }));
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

const rememberSpot = async (stop) => {
    if (practicing || loadSettings().useGps !== true) return;

    const before = currentTrip();
    const drop = stop === "start" ? forgetOldDrop() : null;
    if (stop === "start") forget(LAST_DROP_STORAGE_KEY);

    const { spot } = await findMe();
    const trip = currentTrip();
    if (spot === null || before === null || loadSettings().useGps !== true) return;

    if (stop === "end") {
        const wasUndone = trip !== null && trip.offerId === before.offerId && trip.endedAt === null;
        if (!wasUndone) {
            writeStorage(LAST_DROP_STORAGE_KEY, JSON.stringify({ v: 1, at: before.endedAt, lat: spot.lat, lng: spot.lng }));
        }
    }

    if (trip === null || trip.offerId !== before.offerId) return;

    if (drop !== null) trip.unpaidMiles = milesApart(drop, spot) * ROADS_ARE_LONGER;

    if (stop === "end") trip.gpsMiles = milesGpsSaw(trip.spots, spot);
    else trip.spots[stop] = spot;
    saveTrip(trip);

    if (stop === "store" && storeKey(trip.offer.store) === "") {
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

const milesGpsSaw = ({ start, store }, end) => {
    if (!isSpot(start)) return 0;
    return isSpot(store) ? milesApart(start, store) + milesApart(store, end) : milesApart(start, end);
};

const minutesOnTrip = (trip) => {
    const minutes = minutesBetween(trip.startedAt, trip.endedAt ?? new Date().toISOString());
    return minutes >= 1 && minutes <= LONGEST_TRIP_MINUTES ? minutes : null;
};

const addToTrip = (trip, extra) => {
    const settings = loadSettings();
    const offers = loadOffers();
    const offer = offers.find((offer) => offer.id === trip.offerId);
    if (offer === undefined || !carIsSetUp(settings)) return false;

    offer.appMinutes = offer.appMinutes && extra.appMinutes ? offer.appMinutes + extra.appMinutes : null;
    offer.stops = (offer.stops ?? NORMAL_STOPS) + 1;
    repriceOffer(offer, { pay: offer.pay + extra.pay, miles: offer.miles + extra.miles }, offer.minutes + extra.minutes, settings);

    if (!saveOffers(offers)) return false;
    trip.addOns += 1;
    return saveTrip(trip);
};

const finishTrip = (trip, numbers) => {
    const settings = loadSettings();
    const offers = loadOffers();
    const offer = offers.find((offer) => offer.id === trip.offerId);
    if (offer === undefined || !carIsSetUp(settings)) return null;

    const wait = trip.storeAt && trip.foodAt ? minutesBetween(trip.storeAt, trip.foodAt) : null;
    const waitMakesSense = wait !== null && wait >= 0 && wait <= LONGEST_WAIT_MINUTES && wait < numbers.minutes;

    repriceOffer(offer, { pay: numbers.pay, miles: numbers.miles }, numbers.minutes, settings);
    offer.store = numbers.store;
    offer.trip = {
        startedAt: trip.startedAt,
        endedAt: new Date(Date.parse(trip.startedAt) + numbers.minutes * 60000).toISOString(),
        wait: waitMakesSense ? wait : null,
        unpaidMiles: trip.unpaidMiles,
        cancelled: numbers.cancelled,
        counts: !numbers.cancelled && trip.addOns === 0 && numbers.timeIsReal
    };
    if (isSpot(trip.spots.store)) offer.trip.place = roundedSpot(trip.spots.store);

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
        delete trip.spots.start;
        saveTrip(trip);
    }
};

forgetOldDrop();
forgetOldTrip();
