using System.Net.Http.Json;
using System.Text.Json.Serialization;

var builder = WebApplication.CreateBuilder(args);
var app = builder.Build();

app.UseDefaultFiles();
app.UseStaticFiles();

app.MapGet("/api/location", async () =>
{
    HttpClient client = new HttpClient();
    int spaRaceSessionKey = 9141;
    int driverNumber = 1;

    string locationUrl = $"https://api.openf1.org/v1/location?session_key={spaRaceSessionKey}&driver_number={driverNumber}";

    List<LocationPoint>? locations = await client.GetFromJsonAsync<List<LocationPoint>>(locationUrl);

    if (locations == null || locations.Count == 0)
    {
        return Results.NotFound("No location data found.");
    }

    var usableLocations = locations
    .Where(point => point.X != 0 || point.Y != 0)
    .ToList();
    
    return Results.Ok(usableLocations);
});

app.MapGet("/api/pits", async () =>
{
    HttpClient client = new HttpClient();

    int spaRaceSessionKey = 9141;
    int driverNumber = 1;

    string pitUrl = $"https://api.openf1.org/v1/pit?session_key={spaRaceSessionKey}&driver_number={driverNumber}";

    List<PitStop>? pitStops = await client.GetFromJsonAsync<List<PitStop>>(pitUrl);

    if (pitStops == null || pitStops.Count == 0)
    {
        return Results.NotFound("No pit stop data found.");
    }

    return Results.Ok(pitStops);
});

app.MapGet("/api/laps", async () =>
{
    HttpClient client = new HttpClient();

    int spaRaceSessionKey = 9141;
    int driverNumber = 1;

    string lapsUrl = $"https://api.openf1.org/v1/laps?session_key={spaRaceSessionKey}&driver_number={driverNumber}";

    List<Lap>? laps = await client.GetFromJsonAsync<List<Lap>>(lapsUrl);

    if (laps == null || laps.Count == 0)
    {
        return Results.NotFound("No lap data found.");
    }

    return Results.Ok(laps.OrderBy(lap => lap.LapNumber));
});

// Car telemetry: speed, rpm, gear, throttle, brake (about 4 samples per second)
app.MapGet("/api/car-data", async () =>
{
    HttpClient client = new HttpClient();

    int spaRaceSessionKey = 9141;
    int driverNumber = 1;

    string carDataUrl = $"https://api.openf1.org/v1/car_data?session_key={spaRaceSessionKey}&driver_number={driverNumber}";

    List<CarData>? carData = await client.GetFromJsonAsync<List<CarData>>(carDataUrl);

    if (carData == null || carData.Count == 0)
    {
        return Results.NotFound("No car data found.");
    }

    return Results.Ok(carData.OrderBy(sample => sample.Date));
});

Console.WriteLine ("=== Spa-Francorchamps 2023 Race ===");
Console.WriteLine();

app.Run();

public class LocationPoint
{
    [JsonPropertyName("date")]
    public string Date { get; set; } = "";

    [JsonPropertyName("driver_number")]
    public int DriverNumber { get; set; }

    [JsonPropertyName("session_key")]
    public int SessionKey { get; set; }

    [JsonPropertyName("x")]
    public double X { get; set; }

    [JsonPropertyName("y")]
    public double Y { get; set; }

    [JsonPropertyName("z")]
    public double Z { get; set; }
}

public class PitStop
{
    [JsonPropertyName("date")]
    public string Date { get; set; } = "";

    [JsonPropertyName("driver_number")]
    public int DriverNumber { get; set; }

    [JsonPropertyName("lap_number")]
    public int LapNumber { get; set; }

    [JsonPropertyName("lane_duration")]
    public double? LaneDuration { get; set; }

    [JsonPropertyName("pit_duration")]
    public double? PitDuration { get; set; }

    [JsonPropertyName("stop_duration")]
    public double? StopDuration { get; set; }

    [JsonPropertyName("session_key")]
    public int SessionKey { get; set; }
}

public class Lap
{
    [JsonPropertyName("lap_number")]
    public int LapNumber { get; set; }

    [JsonPropertyName("date_start")]
    public string? DateStart { get; set; }

    [JsonPropertyName("lap_duration")]
    public double? LapDuration { get; set; }

    [JsonPropertyName("is_pit_out_lap")]
    public bool IsPitOutLap { get; set; }

    [JsonPropertyName("duration_sector_1")]
    public double? Sector1 { get; set; }

    [JsonPropertyName("duration_sector_2")]
    public double? Sector2 { get; set; }

    [JsonPropertyName("duration_sector_3")]
    public double? Sector3 { get; set; }
}

public class CarData
{
    [JsonPropertyName("date")]
    public string Date { get; set; } = "";

    [JsonPropertyName("speed")]
    public int Speed { get; set; }

    [JsonPropertyName("rpm")]
    public int Rpm { get; set; }

    [JsonPropertyName("n_gear")]
    public int Gear { get; set; }

    [JsonPropertyName("throttle")]
    public int Throttle { get; set; }

    [JsonPropertyName("brake")]
    public int Brake { get; set; }
}
