using Npgsql;

namespace WebApi.Services;

/// <summary>
/// Henter ferdig JSON for adressesøket fra SQL-funksjonen adresse_sok_json i
/// Backend/Docker/db-init/11_adresse_sok.sql. Feltene er beskrevet i docs/api-kontrakt.md
/// under «Adressesøk».
/// </summary>
public class SokService
{
    private readonly string _connectionString;

    public SokService(IConfiguration config)
    {
        _connectionString = config.GetConnectionString("Postgres")
            ?? throw new InvalidOperationException("Mangler ConnectionStrings:Postgres i appsettings.");
    }

    public async Task<string?> SokAsync(string q, string kommune, CancellationToken ct)
    {
        await using var conn = new NpgsqlConnection(_connectionString);
        await conn.OpenAsync(ct);

        await using var cmd = new NpgsqlCommand("SELECT adresse_sok_json(@q, @kommune)::text;", conn);
        cmd.Parameters.AddWithValue("q", q);
        cmd.Parameters.AddWithValue("kommune", kommune);

        var result = await cmd.ExecuteScalarAsync(ct);
        return result is string json && json.Length > 0 ? json : null;
    }
}
