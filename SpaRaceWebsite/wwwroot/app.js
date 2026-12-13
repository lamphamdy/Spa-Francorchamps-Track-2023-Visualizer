/* 
Find the dot, buttons, and status text.

Create an empty list for location data.

When the page loads:
    Call /api/location
    Store the location points.

When Play is clicked:
    Start a timer.
    Every 200ms:
        Get the next location point.
        Move the dot to that x/y.
        Go to the next point.

When Pause is clicked:
    Stop the timer.

*/

/* *********************************************************************** */

console.log("app.js loaded");
// get the HTML elements
const dot = document.getElementById("driver-dot");
const statusText = document.getElementById("status");
const playButton = document.getElementById("play-button");
const trackArea = document.getElementById("track-area");
const pitStopBox = document.getElementById("pit-stop-box");
const dotLabel = document.getElementById("dot-label");
const trackMap = document.getElementById("track-map");
const lapDisplay = document.getElementById("lap-display");
const zoomInButton = document.getElementById("zoom-in-button");
const zoomOutButton = document.getElementById("zoom-out-button");
const zoomLevelText = document.getElementById("zoom-level");
const followButton = document.getElementById("follow-button");
const lapSelect = document.getElementById("lap-select");

let laps = []; // lap start times from /api/laps
let carData = [];  // speed / rpm / gear / throttle / brake samples from /api/car-data
let carTimes = []; // time of every car sample in ms

// Side panel elements
const speedValue = document.getElementById("speed-value");
const gearValue = document.getElementById("gear-value");
const rpmValue = document.getElementById("rpm-value");
const rpmBar = document.getElementById("rpm-bar");
const throttleBar = document.getElementById("throttle-bar");
const brakeLight = document.getElementById("brake-light");
const currentLapTime = document.getElementById("current-lap-time");
const lastLapTime = document.getElementById("last-lap-time");
const bestLapTime = document.getElementById("best-lap-time");
const bestLapNumber = document.getElementById("best-lap-number");
const sectorValues = [
    document.getElementById("sector-1"),
    document.getElementById("sector-2"),
    document.getElementById("sector-3")
];
const MAX_RPM = 13000; // full RPM bar (F1 engines are limited to 15,000, this car tops out ~12,500)

// CAMERA
const ZOOM_LEVELS = [1, 1.5, 2, 3, 4, 6];
let zoomIndex = 0;      // which ZOOM_LEVELS entry we are on
let followDot = false;  // true = camera keeps the dot in the middle
// Point of the map shown in the middle of the window, as a fraction of the map (0..1)
let cameraX = 0.5;
let cameraY = 0.5;
let shownZoom = 1;      // zoom currently on screen (glides toward ZOOM_LEVELS[zoomIndex])

// SMOOTH PLAYBACK
const PLAYBACK_SPEED = 2.4;   // 2.4x real time (same pace as the old 1 point / 100ms)
const CAMERA_SMOOTHING = 0.12; // seconds; bigger = lazier, smoother camera
const ZOOM_SMOOTHING = 0.1;    // seconds
let isPlaying = false;
let raceTime = 0;          // race clock in ms; the dot is drawn where the car was at this time
let pointTimes = [];       // time of every location point in ms (same order as locationData)
let lastFrameTime = null;

let locationData = []; // this list will store API data from /api/location
let currentIndex = 0; // tell us which point is currently showing -> each time the dots move -> +1 index
let holdIntervalId = null; //For the holding on the back/forward buttons
let holdSpeed = 1; 
let pitStops = [];
let pitStopDotIndexes = [];

// LOAD THE API DATA USING async
async function loadLocationData() {
    statusText.textContent = "Loading location data..."; //Getting API data takes time!!

    const response = await fetch ("/api/location"); //GET DATA, WAIT FOR THE DATA BEFORE PROCEEDING

    //API RESPOND COME BACK AS JSON FILE
    locationData = await response.json(); //convert json -> javascript list/object

    //Turn every date into milliseconds once, so the animation doesn't have to every frame
    pointTimes = locationData.map((point) => new Date(point.date).getTime());

    statusText.textContent = `Loaded ${locationData.length} location points.`; //print how many points loaded

    console.log(locationData);
}

async function loadPitStopData() {
    const response = await fetch("/api/pits");

    if (!response.ok) {
        console.log("No pit stop data found.");
        pitStops = [];
        return;
    }

    pitStops = await response.json();

    console.log("Pit stops:", pitStops);
}

async function loadCarData() {
    const response = await fetch("/api/car-data");

    if (!response.ok) {
        console.log("No car data found.");
        carData = [];
        return;
    }

    carData = await response.json();
    carTimes = carData.map((sample) => new Date(sample.date).getTime());

    console.log(`Loaded ${carData.length} car data samples`);
}

async function loadLapData() {
    const response = await fetch("/api/laps");

    if (!response.ok) {
        console.log("No lap data found.");
        laps = [];
        return;
    }

    // Turn the date text into milliseconds once, so we don't do it every frame
    laps = (await response.json()).map((lap) => ({
        lapNumber: lap.lap_number,
        startTime: new Date(lap.date_start).getTime(),
        endTime: new Date(lap.date_start).getTime() + (lap.lap_duration ?? 0) * 1000,
        duration: lap.lap_duration, // seconds (null if unknown)
        sectors: [lap.duration_sector_1, lap.duration_sector_2, lap.duration_sector_3]
    }));

    console.log("Laps:", laps);
}

function findPitStopDotIndexes() {
    pitStopDotIndexes = [];

    pitStops.forEach((pitStop) => {
        const pitTime = new Date(pitStop.date).getTime();

        let closestIndex = 0;
        let smallestDifference = Infinity;

        locationData.forEach((point, index) => {
            const pointTime = new Date(point.date).getTime();
            const difference = Math.abs(pointTime - pitTime);

            if (difference < smallestDifference) {
                smallestDifference = difference;
                closestIndex = index;
            }
        });

        pitStopDotIndexes.push({
            index: closestIndex,
            lapNumber: pitStop.lap_number,
            duration: pitStop.lane_duration ?? pitStop.pit_duration ?? "unknown",
            differenceSeconds: smallestDifference / 1000
        });

        console.log(
            `Pit stop lap ${pitStop.lap_number} closest dot index: ${closestIndex}`,
            `difference: ${smallestDifference / 1000} seconds`
        );
    });
}

// Size of assets/circuit.jpg in pixels
const IMAGE_WIDTH = 2880;
const IMAGE_HEIGHT = 1920;

// Maps OpenF1 (x, y) coordinates to pixels in circuit.jpg.
// It is a perspective transform (homography), fitted to landmark corners
// (La Source, Les Combes, Rivage, Pouhon, Stavelot, Bus Stop, ...),
// so it handles the rotation, scale and slight camera tilt of the photo.
// Only valid for circuit.jpg: refit it if you change the image.
const TRACK_TRANSFORM = [
    [-0.0051253296348708986, -0.13534373471038008, 723.666458339947],
    [-0.12944409197199822, -0.003612589824238381, 1207.693644253696],
    [-2.3170665635043668e-06, -3.7311842914012143e-06, 1.0]
];

function scalePoint(point) {
    const h = TRACK_TRANSFORM;

    const w = h[2][0] * point.x + h[2][1] * point.y + h[2][2];
    const imageX = (h[0][0] * point.x + h[0][1] * point.y + h[0][2]) / w;
    const imageY = (h[1][0] * point.x + h[1][1] * point.y + h[1][2]) / w;

    // Image pixels -> fraction of the map (0 = left/top edge, 1 = right/bottom edge).
    // Fractions stay correct at every zoom level.
    return {
        x: imageX / IMAGE_WIDTH,
        y: imageY / IMAGE_HEIGHT
    };
}

//Jump to currentIndex (used by hold buttons, lap select and at start-up)
function showDotAtCurrentIndex() {
    if (locationData.length === 0) {
        return;
    }

    if (currentIndex < 0) {
        currentIndex = 0;
    }

    if (currentIndex >= locationData.length) {
        currentIndex = locationData.length - 1;
    }

    //Move the race clock to this point; the animation loop draws it
    raceTime = pointTimes[currentIndex];
    updateInfo();
}

//Update the text parts (lap, pit stop, status) for currentIndex
function updateInfo() {
    const point = locationData[currentIndex];

    updatePitStopUI();
    updateLapDisplay(point);

    statusText.textContent = `Point ${currentIndex + 1} of ${locationData.length}`;
}

//Where the car was at raceTime, as a map fraction.
//Between two points we blend them, so the dot glides instead of jumping.
function getDotPositionAtRaceTime() {
    const point = scalePoint(locationData[currentIndex]);
    const nextIndex = currentIndex + 1;

    if (nextIndex >= locationData.length) {
        return { x: point.x, y: point.y, speedX: 0, speedY: 0 };
    }

    const nextPoint = scalePoint(locationData[nextIndex]);
    const gap = pointTimes[nextIndex] - pointTimes[currentIndex];
    let progress = gap > 0 ? (raceTime - pointTimes[currentIndex]) / gap : 0;
    progress = Math.min(1, Math.max(0, progress));

    //How fast the dot is moving on screen (map fraction per second), used by the camera
    const speedFactor = isPlaying && gap > 0 ? (1000 * PLAYBACK_SPEED) / gap : 0;

    return {
        x: point.x + (nextPoint.x - point.x) * progress,
        y: point.y + (nextPoint.y - point.y) * progress,
        speedX: (nextPoint.x - point.x) * speedFactor,
        speedY: (nextPoint.y - point.y) * speedFactor
    };
}

//Moves raceTime forward while playing and keeps currentIndex in step with it
function advancePlayback(secondsPassed) {
    raceTime += secondsPassed * 1000 * PLAYBACK_SPEED;

    let indexChanged = false;

    while (currentIndex + 1 < locationData.length && pointTimes[currentIndex + 1] <= raceTime) {
        currentIndex++;
        indexChanged = true;
    }

    //Reached the end -> go back to the start, like before
    if (currentIndex + 1 >= locationData.length) {
        currentIndex = 0;
        raceTime = pointTimes[0];
        indexChanged = true;
    }

    if (indexChanged) {
        updateInfo();
    }
}

//Runs every screen refresh (~60 times a second) and draws everything
function animationFrame(now) {
    //Seconds since the last frame (capped so a background tab doesn't jump far)
    const secondsPassed = lastFrameTime === null ? 0 : Math.min((now - lastFrameTime) / 1000, 0.1);
    lastFrameTime = now;

    if (locationData.length > 0) {
        if (isPlaying) {
            advancePlayback(secondsPassed);
        }

        const dotPosition = getDotPositionAtRaceTime();

        dot.style.left = dotPosition.x * 100 + "%";
        dot.style.top = dotPosition.y * 100 + "%";
        dotLabel.style.left = dotPosition.x * 100 + "%";
        dotLabel.style.top = dotPosition.y * 100 + "%";

        updateCamera(dotPosition, secondsPassed);
        updateTelemetry();
        updateLapTimes();
    }

    requestAnimationFrame(animationFrame);
}

requestAnimationFrame(animationFrame);

function startHolding(direction) {
    stopHolding();

    holdSpeed = 1;

    holdIntervalId = setInterval(() => {
        currentIndex += direction * holdSpeed;

        if (currentIndex <= 0) {
            currentIndex = 0;
            stopHolding();
        }

        if (currentIndex >= locationData.length - 1) {
            currentIndex = locationData.length - 1;
            stopHolding();
        }

        showDotAtCurrentIndex();

        holdSpeed++;

        if (holdSpeed > 50) {
            holdSpeed = 50;
        }
    }, 100);
}

function stopHolding() {
    if (holdIntervalId !== null) {
        clearInterval(holdIntervalId);
        holdIntervalId = null;
    }
    holdSpeed = 1; //Reset speed when stop holding
}

//One button for both: click to play, click again to pause
playButton.addEventListener("click", () => { // when click do this !
    //The animation loop moves the dot while isPlaying is true
    isPlaying = !isPlaying;

    playButton.classList.toggle("is-active", isPlaying);
    //\uFE0E keeps the symbol as plain text instead of a colour emoji
    playButton.textContent = isPlaying ? "\u275A\u275A Pause" : "\u25B6\uFE0E Play";

    if (!isPlaying) {
        statusText.textContent = "Paused";
    }
})

async function startVisualizer() {
    await loadLocationData();
    await loadPitStopData();
    await loadLapData();
    await loadCarData();

    findPitStopDotIndexes();
    fillLapSelect();

    // Put the dot at its starting point straight away
    showDotAtCurrentIndex();
}

startVisualizer();

const backwardButton = document.getElementById("backward-button");
const forwardButton = document.getElementById("forward-button");

backwardButton.addEventListener("mousedown", () => {
    startHolding(-1);
});

forwardButton.addEventListener("mousedown", () => {
    startHolding(1);
});

backwardButton.addEventListener("mouseup", stopHolding);
forwardButton.addEventListener("mouseup", stopHolding);

backwardButton.addEventListener("mouseleave", stopHolding);
forwardButton.addEventListener("mouseleave", stopHolding);

backwardButton.addEventListener("touchstart", () => {
    startHolding(-1);
});

forwardButton.addEventListener("touchstart", () => {
    startHolding(1);
});

backwardButton.addEventListener("touchend", stopHolding);
forwardButton.addEventListener("touchend", stopHolding);

//Check if the current dot is in pit stop
function getCurrentPitStop() {
    for (const pitStopDot of pitStopDotIndexes) {
        const distanceFromPitDot = Math.abs(currentIndex - pitStopDot.index);

        if (distanceFromPitDot <= 50) {
            return pitStopDot;
        }
    }

    return null;
}

//Show or hide the pit stop UI
function updatePitStopUI() {
    const pitStop = getCurrentPitStop();

    if (pitStop === null) {
        pitStopBox.style.display = "none";
        dotLabel.style.display = "none";
        return;
    }

    pitStopBox.style.display = "block";
    pitStopBox.textContent = `PIT STOP - Lap ${pitStop.lapNumber}`;

    dotLabel.style.display = "block";
    dotLabel.textContent = `Pit stop ${pitStop.duration}s`;
}
// ===================== LAP DISPLAY =====================

//Find which lap the dot is on, using the time of the current point
function updateLapDisplay(point) {
    if (laps.length === 0) {
        lapDisplay.textContent = "Lap -";
        return;
    }

    const pointTime = new Date(point.date).getTime();
    const firstLap = laps[0];
    const lastLap = laps[laps.length - 1];

    if (pointTime < firstLap.startTime) {
        lapDisplay.textContent = "Before race start";
        return;
    }

    if (pointTime > lastLap.endTime) {
        lapDisplay.textContent = `Finished - ${lastLap.lapNumber} laps`;
        return;
    }

    //The current lap is the last one that started before this point
    let currentLap = firstLap;
    for (const lap of laps) {
        if (lap.startTime <= pointTime) {
            currentLap = lap;
        }
    }

    lapDisplay.textContent = `Lap ${currentLap.lapNumber} / ${lastLap.lapNumber}`;
}

// ===================== CAMERA (ZOOM + FOLLOW) =====================

//How much to move toward a target this frame, so it takes about `smoothing` seconds to catch up
//(same feel at 30, 60 or 120 frames per second)
function easeAmount(secondsPassed, smoothing) {
    return 1 - Math.exp(-secondsPassed / smoothing);
}

//Move and size the map so the camera point is in the middle of the window.
//Called every frame by animationFrame.
function updateCamera(dotPosition = null, secondsPassed = 0) {
    //Zoom glides to the chosen level instead of snapping
    const targetZoom = ZOOM_LEVELS[zoomIndex];
    shownZoom += (targetZoom - shownZoom) * easeAmount(secondsPassed, ZOOM_SMOOTHING);
    if (Math.abs(targetZoom - shownZoom) < 0.001) {
        shownZoom = targetZoom;
    }

    const viewWidth = trackArea.clientWidth;
    const viewHeight = trackArea.clientHeight;
    const mapWidth = viewWidth * shownZoom;
    const mapHeight = viewHeight * shownZoom;

    //When following, the camera eases toward the dot (smooth, no jerks).
    //It aims a little ahead of the dot, by how far the dot moves during the easing time,
    //so the easing doesn't leave the camera trailing behind on fast straights.
    if (followDot && dotPosition !== null) {
        const targetX = dotPosition.x + dotPosition.speedX * CAMERA_SMOOTHING;
        const targetY = dotPosition.y + dotPosition.speedY * CAMERA_SMOOTHING;

        const amount = easeAmount(secondsPassed, CAMERA_SMOOTHING);
        cameraX += (targetX - cameraX) * amount;
        cameraY += (targetY - cameraY) * amount;
    }

    //How far to slide the map so the camera point lands in the middle
    let shiftX = viewWidth / 2 - cameraX * mapWidth;
    let shiftY = viewHeight / 2 - cameraY * mapHeight;

    //Don't slide past the edge of the map (no empty space showing)
    shiftX = Math.min(0, Math.max(viewWidth - mapWidth, shiftX));
    shiftY = Math.min(0, Math.max(viewHeight - mapHeight, shiftY));

    //When looking around by hand, remember where the camera really ended up after the edge check
    if (!followDot) {
        cameraX = (viewWidth / 2 - shiftX) / mapWidth;
        cameraY = (viewHeight / 2 - shiftY) / mapHeight;
    }

    trackMap.style.width = mapWidth + "px";
    trackMap.style.height = mapHeight + "px";
    trackMap.style.transform = `translate(${shiftX}px, ${shiftY}px)`;

    zoomLevelText.textContent = targetZoom + "x";
    zoomInButton.disabled = zoomIndex === ZOOM_LEVELS.length - 1;
    zoomOutButton.disabled = zoomIndex === 0;
}

zoomInButton.addEventListener("click", () => {
    if (zoomIndex < ZOOM_LEVELS.length - 1) {
        zoomIndex++;
        updateCamera();
    }
});

zoomOutButton.addEventListener("click", () => {
    if (zoomIndex > 0) {
        zoomIndex--;
        updateCamera();
    }
});

function setFollowDot(isOn) {
    followDot = isOn;
    followButton.textContent = isOn ? "\u25CE Follow Dot: On" : "\u25CE Follow Dot: Off";
    followButton.classList.toggle("is-active", isOn);
    updateCamera();
}

followButton.addEventListener("click", () => {
    setFollowDot(!followDot);
});

//Drag the map with the mouse to look around (turns Follow off)
let dragStart = null;

trackArea.addEventListener("mousedown", (event) => {
    //Clicking the +/- buttons is not a drag
    if (event.target.closest("#zoom-controls")) {
        return;
    }

    dragStart = { mouseX: event.clientX, mouseY: event.clientY, cameraX, cameraY };
    trackArea.classList.add("dragging");
    event.preventDefault(); //stop the browser dragging the image instead
});

window.addEventListener("mousemove", (event) => {
    if (dragStart === null) {
        return;
    }

    //Ignore tiny wobbles so a plain click doesn't count as a drag
    const movedDistance = Math.hypot(event.clientX - dragStart.mouseX, event.clientY - dragStart.mouseY);
    if (movedDistance < 3) {
        return;
    }

    if (followDot) {
        setFollowDot(false);
    }

    const mapWidth = trackMap.clientWidth;
    const mapHeight = trackMap.clientHeight;

    //Dragging right moves the map right, so the camera looks further left
    cameraX = dragStart.cameraX - (event.clientX - dragStart.mouseX) / mapWidth;
    cameraY = dragStart.cameraY - (event.clientY - dragStart.mouseY) / mapHeight;
    updateCamera();
});

window.addEventListener("mouseup", () => {
    dragStart = null;
    trackArea.classList.remove("dragging");
});

updateCamera();

// ===================== JUMP TO LAP =====================

//Index of the first location point at or after a time (the points are in time order)
function findIndexAtTime(time) {
    let low = 0;
    let high = locationData.length - 1;

    //Binary search: halve the range each step instead of checking all 31,000 points
    while (low < high) {
        const middle = Math.floor((low + high) / 2);

        if (new Date(locationData[middle].date).getTime() < time) {
            low = middle + 1;
        } else {
            high = middle;
        }
    }

    return low;
}

//Fill the dropdown with one option per lap
function fillLapSelect() {
    lapSelect.innerHTML = "";

    const startOption = document.createElement("option");
    startOption.value = "0";
    startOption.textContent = "Start of data";
    lapSelect.appendChild(startOption);

    laps.forEach((lap) => {
        const option = document.createElement("option");
        option.value = String(findIndexAtTime(lap.startTime));
        option.textContent = `Lap ${lap.lapNumber}`;
        lapSelect.appendChild(option);
    });

    lapSelect.disabled = locationData.length === 0;
}

lapSelect.addEventListener("change", () => {
    currentIndex = Number(lapSelect.value);
    showDotAtCurrentIndex();
});

// ===================== SIDE PANELS (CAR DATA + LAP TIMES) =====================

//Index of the last item in a sorted list of times that is at or before `time` (-1 if none)
function findLastIndexBefore(times, time) {
    let low = 0;
    let high = times.length - 1;
    let found = -1;

    while (low <= high) {
        const middle = Math.floor((low + high) / 2);

        if (times[middle] <= time) {
            found = middle;
            low = middle + 1;
        } else {
            high = middle - 1;
        }
    }

    return found;
}

//Show speed / gear / rpm / throttle / brake at the current race time
function updateTelemetry() {
    const index = findLastIndexBefore(carTimes, raceTime);

    if (index === -1) {
        return;
    }

    const sample = carData[index];

    speedValue.textContent = sample.speed;
    gearValue.textContent = sample.n_gear === 0 ? "N" : sample.n_gear;
    rpmValue.textContent = sample.rpm.toLocaleString();

    rpmBar.style.width = Math.min(100, (sample.rpm / MAX_RPM) * 100) + "%";
    throttleBar.style.width = Math.min(100, sample.throttle) + "%";

    //OpenF1 brake is only 0 (off) or 100 (on), so show it as a light
    const isBraking = sample.brake > 0;
    brakeLight.classList.toggle("on", isBraking);
    brakeLight.textContent = isBraking ? "ON" : "OFF";
}

//Seconds -> "1:52.345" for lap times, "36.136" for sectors (or "--" if unknown)
//decimals: how many digits after the point
function formatLapTime(seconds, decimals = 3) {
    if (seconds === null || seconds === undefined) {
        return "--";
    }

    const minutes = Math.floor(seconds / 60);
    const rest = (seconds - minutes * 60).toFixed(decimals);

    if (minutes === 0) {
        return rest;
    }

    //pad seconds to two digits: 1:05.2 not 1:5.2
    const width = decimals > 0 ? decimals + 3 : 2;
    return `${minutes}:${rest.padStart(width, "0")}`;
}

//Stopwatch style, always with minutes: "0:07.5", "1:23.4"
function formatTimer(seconds) {
    const minutes = Math.floor(seconds / 60);
    const rest = (seconds - minutes * 60).toFixed(1).padStart(4, "0");
    return `${minutes}:${rest}`;
}

//Running lap timer, last lap with sectors, and best lap so far
function updateLapTimes() {
    if (laps.length === 0) {
        return;
    }

    //Which lap are we on? (same rule as the lap counter)
    let currentLapIndex = -1;
    for (let i = 0; i < laps.length; i++) {
        if (laps[i].startTime <= raceTime) {
            currentLapIndex = i;
        }
    }

    const lastLap = laps[laps.length - 1];
    const raceFinished = raceTime > lastLap.endTime;

    //Current lap: a stopwatch since the lap started
    if (currentLapIndex === -1 || raceFinished) {
        currentLapTime.textContent = "--";
    } else {
        const secondsIntoLap = (raceTime - laps[currentLapIndex].startTime) / 1000;
        currentLapTime.textContent = formatTimer(secondsIntoLap);
    }

    //Laps that are fully finished
    const finishedCount = raceFinished ? laps.length : currentLapIndex;
    const finishedLaps = laps.slice(0, Math.max(0, finishedCount));

    //Last lap
    const previousLap = finishedLaps[finishedLaps.length - 1];
    lastLapTime.textContent = previousLap ? formatLapTime(previousLap.duration) : "--";
    sectorValues.forEach((element, i) => {
        element.textContent = previousLap ? formatLapTime(previousLap.sectors[i]) : "--";
    });

    //Best lap so far
    let bestLap = null;
    for (const lap of finishedLaps) {
        if (lap.duration && (bestLap === null || lap.duration < bestLap.duration)) {
            bestLap = lap;
        }
    }

    bestLapTime.textContent = bestLap ? formatLapTime(bestLap.duration) : "--";
    bestLapNumber.textContent = bestLap ? `Lap ${bestLap.lapNumber}` : "";
}
