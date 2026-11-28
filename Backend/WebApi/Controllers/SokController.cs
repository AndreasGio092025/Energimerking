using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Mvc;
using WebApi.Services;

namespace WebApi.Controllers;

/// <summary>
/// Adressesøk over alle adresser med enheter i en kommune (i dag bare Oslo), uavhengig av hva kartet
/// har lastet. Feltene står i docs/api-kontrakt.md under «Adressesøk». Parametrene sjekkes her, så
/// klienten får norsk 400-tekst før databasen kalles. Uventede feil håndteres av den felles
/// feilhåndteringen i Program.cs.
/// </summary>
[ApiController]
[Route("api/sok")]
public partial class SokController : ControllerBase
{
    private const int MinLengde = 3;
    private const int MaksLengde = 100;

    private readonly SokService _service;

    public SokController(SokService service)
    {
        _service = service;
    }

    [HttpGet]
    [Produces("application/json")]
    public async Task<IActionResult> Sok(string? q, string? kommune = "0301", CancellationToken ct = default)
    {
        var tekst = (q ?? "").Trim();
        // Tegnsetting og mellomrom teller ikke («---» og «a--» er ugyldige), som i kontrakten.
        var bokstaverOgSifre = tekst.Count(char.IsLetterOrDigit);
        if (bokstaverOgSifre < MinLengde || tekst.Length > MaksLengde)
            return BadRequest($"q må ha minst {MinLengde} bokstaver eller sifre og høyst {MaksLengde} tegn.");

        var kommunenummer = string.IsNullOrWhiteSpace(kommune) ? "0301" : kommune.Trim();
        if (!FireSiffer().IsMatch(kommunenummer))
            return BadRequest("kommune må være et kommunenummer med fire siffer, f.eks. 0301.");

        try
        {
            var json = await _service.SokAsync(tekst, kommunenummer, ct);
            return json == null ? NotFound() : Content(json, "application/json");
        }
        catch (Exception ex) when (ct.IsCancellationRequested && ex is OperationCanceledException or Npgsql.NpgsqlException)
        {
            // Søkefeltet avbryter forrige søk ved hvert tastetrykk. Det er normalt og skal ikke logges som serverfeil.
            return new EmptyResult();
        }
    }

    [GeneratedRegex("^[0-9]{4}$")]
    private static partial Regex FireSiffer();
}
