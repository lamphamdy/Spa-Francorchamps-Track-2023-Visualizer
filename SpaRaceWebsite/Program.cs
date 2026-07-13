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
    .Take(2000)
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