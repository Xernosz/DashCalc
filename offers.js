const OFFERS_STORAGE_KEY = "dashcalc-offers";
const NEW_DAY_STARTS_AT_HOUR = 4;

const loadOffers = () => {
    const savedJson = readStorage(OFFERS_STORAGE_KEY);
    if (savedJson === null) return [];

    try {
        const parsed = JSON.parse(savedJson);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
};

const saveOffers = (offers) => {
    const saved = writeStorage(OFFERS_STORAGE_KEY, JSON.stringify(offers));
    if (saved) askToKeepData();
    return saved;
};

const newOfferId = () => {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
};

const addOffer = (offer) => {
    const offers = loadOffers();
    offers.push(offer);
    return saveOffers(offers);
};

const deleteOffer = (id) => {
    const offers = loadOffers();
    const offer = offers.find((offer) => offer.id === id);
    if (offer !== undefined) offer.deletedAt = new Date().toISOString();
    saveOffers(offers);
};

const restoreOffer = (id) => {
    const offers = loadOffers();
    const offer = offers.find((offer) => offer.id === id);
    if (offer !== undefined) delete offer.deletedAt;
    saveOffers(offers);
};

const carBehind = (offer, settings) => {
    const day = new Date(offer.at);
    const carNow = carFrom(settings, day);
    const driven = milesDriven(offer.miles, offer.farTrip);
    if (!(driven > 0) || !Number.isFinite(offer.gas) || !Number.isFinite(offer.wear)) return carNow;

    const taxedPay = offer.pay - mileageDeductionFor(driven, carNow);
    const taxRateThen = offer.tax > 0 && taxedPay > 0.01 ? offer.tax / taxedPay : carNow.taxRate;

    return {
        ...carNow,
        gasPricePerGallon: offer.gas / driven,
        milesPerGallon: 1,
        wearCentsPerMile: offer.wear / driven * 100,
        taxRate: offer.taxRate ?? taxRateThen
    };
};

const repriceOffer = (offer, changes, minutes, settings) => {
    const car = carBehind(offer, settings);
    const redone = evaluateOffer(changes.pay ?? offer.pay, changes.miles ?? offer.miles, offer.farTrip, car, minutes);

    offer.pay = redone.pay;
    offer.miles = redone.miles;
    offer.minutes = redone.minutes;
    offer.gas = redone.gas;
    offer.wear = redone.wear;
    offer.tax = redone.tax;
    offer.taxRate = car.taxRate;
    offer.keep = redone.keep;
    offer.hourly = redone.hourly;
    offer.perMile = redone.perMile;
    offer.grade = redone.grade;
};

const minutesAfterEdit = (offer, newMiles, settings) => {
    if (!Number.isFinite(offer.minutes) || !Number.isFinite(offer.miles)) return undefined;
    if (offer.trip) return offer.minutes;

    const extraMiles = milesDriven(newMiles, offer.farTrip) - milesDriven(offer.miles, offer.farTrip);
    const extraMinutes = extraMiles / Number(settings.avgSpeed) * 60;
    return Math.max(offer.minutes + extraMinutes, SHORTEST_POSSIBLE_TRIP_MINUTES);
};

const updateOfferField = (id, field, value) => {
    const settings = loadSettings();
    if (!carIsSetUp(settings)) return;

    const offers = loadOffers();
    const offer = offers.find((offer) => offer.id === id);
    if (offer === undefined) return;

    const minutes = field === "miles" ? minutesAfterEdit(offer, value, settings) : offer.minutes ?? undefined;
    repriceOffer(offer, { [field]: value }, minutes, settings);
    saveOffers(offers);
};

const offersNotDeleted = () => {
    return loadOffers().filter((offer) => !offer.deletedAt);
};

const workDayOf = (moment) => {
    const shifted = new Date(moment);
    shifted.setHours(shifted.getHours() - NEW_DAY_STARTS_AT_HOUR);
    return shifted.toDateString();
};

const offersFromToday = () => {
    const today = workDayOf(new Date());
    return offersNotDeleted().filter((offer) => workDayOf(new Date(offer.at)) === today);
};

const DELETED_RECORD_LIFESPAN_DAYS = 30;

const purgeOldDeletes = () => {
    const cutoff = Date.now() - DELETED_RECORD_LIFESPAN_DAYS * 24 * 60 * 60 * 1000;
    const offers = loadOffers();
    const kept = offers.filter((offer) => !offer.deletedAt || new Date(offer.deletedAt).getTime() > cutoff);

    if (kept.length !== offers.length) saveOffers(kept);
};

purgeOldDeletes();

const addUp = (offers, field) => {
    return offers.reduce((total, offer) => total + Number(offer[field] || 0), 0);
};

const addUpMilesDriven = (offers) => {
    return offers.reduce((total, offer) => total + Number(milesDriven(offer.miles, offer.farTrip) || 0), 0);
};

const unpaidMilesOf = (offer) => {
    const miles = offer.trip?.unpaidMiles;
    return Number.isFinite(miles) && miles > 0 ? miles : 0;
};

const costPerMileOf = (offer) => {
    const driven = milesDriven(offer.miles, offer.farTrip);
    return driven > 0 ? (Number(offer.gas || 0) + Number(offer.wear || 0)) / driven : 0;
};

const gradeOf = (offer) => {
    const perMile = Number.isFinite(offer.perMile) ? offer.perMile : offer.keep / milesDriven(offer.miles, offer.farTrip);
    return gradeFor(offer.keep, perMile) || "F";
};

const summarizeOffers = (offers) => {
    const taken = offers.filter((offer) => offer.took);
    const unpaidMiles = taken.reduce((total, offer) => total + unpaidMilesOf(offer), 0);
    const unpaidCost = taken.reduce((total, offer) => total + unpaidMilesOf(offer) * costPerMileOf(offer), 0);
    const keptTotal = addUp(taken, "keep") - unpaidCost;
    const hoursTotal = addUp(taken, "minutes") / 60;
    const milesTotal = addUpMilesDriven(taken) + unpaidMiles;

    return {
        seen: offers.length,
        took: taken.length,
        skipped: offers.length - taken.length,
        kept: keptTotal,
        miles: milesTotal,
        unpaidMiles: unpaidMiles,
        hourly: hoursTotal > 0 ? keptTotal / hoursTotal : null,
        perMile: milesTotal > 0 ? keptTotal / milesTotal : null
    };
};
