// One colour for each club, for what is drawn beside or behind it: a picked side of a bracket, the two halves of a match, a
// split bar (28 December 2026, docs/DEVELOPMENT.md §9.144). The feeds that fill our `clubs` table send a logo and no colour,
// so without this every club outside the NHL and the baseball postseason was the league's gold. Each is one of the colours
// of the club's own crest (src/data/crestArt.ts, held together by supabase/tests/crest.test.mjs): its first that is a colour
// and not black, white or grey, or the one that tells it from its rivals (Denver's orange, Seattle's green). Read through
// `hueOf` in src/lib/clubOf.ts. The NHL's are NHL_COLORS in src/lib/format.ts.
export const HUES: Record<string, string> = {
  nfl: `
    ARI:97233F ATL:A71930 BAL:241773 BUF:00338D CAR:0085CA CHI:C83803 CIN:FB4F14 CLE:FF3C00 DAL:003594
    DEN:FB4F14 DET:0076B6 GB:204E32 HOU:A71930 IND:002C5F JAX:006778 KC:E31837 LAC:0080C6 LAR:003594 LV:A5ACAF
    MIA:008E97 MIN:4F2683 NE:002244 NO:D3BC8D NYG:0B2265 NYJ:125740 PHI:004C54 PIT:FFB612 SEA:69BE28 SF:AA0000
    TB:A71930 TEN:4B92DB WSH:5A1414`,
  nba: `
    ATL:C8102E BKN:8B8F94 BOS:007A33 CHA:00788C CHI:CE1141 CLE:6F263D DAL:00538C DEN:FEC524 DET:1D42BA GS:1D428A
    HOU:CE1141 IND:FDBB30 LAC:C8102E LAL:552583 MEM:7F9BD1 MIA:98002E MIL:00471B MIN:236192 NO:0C2340 NY:006BB6
    OKC:007AC1 ORL:0077C0 PHI:006BB6 PHX:E56020 POR:E03A3E SAC:5A2D81 SA:C4CED4 TOR:CE1141 UTAH:002B5C
    WSH:002B5C`,
  mlb: `
    AZ:A71930 ATH:003831 ATL:CE1141 BAL:DF4601 BOS:BD3039 CHC:0E3386 CIN:C6011F CLE:E50022 COL:33006F CWS:C4CED4
    DET:FA4616 HOU:EB6E1F KC:004687 LAA:BA0021 LAD:005A9C MIA:0077A8 MIL:FFC52F MIN:D31145 NYM:FF5910 NYY:0C2340
    PHI:E81828 PIT:FDB827 SD:FFC425 SEA:005C5C SF:FD5A1E STL:C41E3A TB:8FBCE6 TEX:003278 TOR:134A8E WSH:AB0003`,
  soccer: `
    arsenal:DB0007 aston_villa:670E36 birmingham_city:1A3FBF bournemouth:DA291C brentford:D20000
    brighton_hove_albion:0057B8 burnley:6C1D45 charlton_athletic:D4021D chelsea:034694 coventry_city:4FA3DC
    crystal_palace:1B458F everton:003399 fulham:8B8F94 hull_city:F5A12D ipswich_town:0044A9 leeds_united:1D428A
    leicester_city:003090 liverpool:C8102E london_city_lionesses:0B1F3F manchester_city:6CABDD
    manchester_united:DA291C newcastle_united:8B8F94 nottingham_forest:DD0000 southampton:D71920
    sunderland:EB172B tottenham_hotspur:132257 west_ham_united:7A263A wolverhampton_wanderers:FDB913
    angel_city:F5B9AE atlanta_united:80000A austin:00B140 bay:051C2C charlotte:1A85C8 chicago_fire:B81137
    chicago_stars:41B6E6 cincinnati:003087 colorado_rapids:862633 columbus_crew:FEDD00 d_c_united:EF3E42
    dallas:C8102E gotham:9ADBE8 houston_dash:FF6B00 houston_dynamo:FF6B00 inter_miami:F7B5CD
    kansas_city_current:62CBC9 la_galaxy:00245D lafc:C39E6D minnesota_united:8CD2F4 montreal:0033A0
    nashville:ECE83A new_england_revolution:0A2240 new_york_city:6CACE4 north_carolina_courage:01426A
    orlando_city:633492 orlando_pride:5F259F philadelphia_union:071B2C portland_thorns:971D1F
    portland_timbers:00482B racing_louisville:C5B5F2 real_salt_lake:B30838 red_bull_new_york:BA0C2F
    san_diego:12213F san_diego_wave:032E62 san_jose_earthquakes:0067B1 seattle_reign:0C2340
    seattle_sounders:5D9741 sporting_kansas_city:91B0D5 st_louis_city:DD004A toronto:B81137 utah_royals:FDB71A
    vancouver_whitecaps:00245E washington_spirit:EDE939 america:F7D94C atlas:C8102E atletico_de_san_luis:C8102E
    cruz_azul:1D4FA1 guadalajara:CD1F2D juarez:7AC143 leon:007A3D mazatlan:4B2E83 monterrey:0B2A5B necaxa:D71920
    pachuca:0A2A66 puebla:1D4FA1 pumas_unam:0B1F41 santos_laguna:00833E tigres_uanl:FDB515 tijuana:C8102E
    toluca:C8102E ajax_amsterdam:D2122E atalanta:1E71B8 athletic_club:EE2523 atletico_madrid:CB3524
    barcelona:A50044 bayer_leverkusen:E32221 bayern_munich:DC052D benfica:D0021B bodo_glimt:FFE600
    bologna:A21C26 borussia_dortmund:FDE100 celtic:16973B club_brugge:0078BF copenhagen:0F3F8F
    eintracht_frankfurt:E1000F fenerbahce:163962 feyenoord_rotterdam:D8232A galatasaray:A90432
    internazionale:0068A8 juventus:8B8F94 lille:E01E13 lyon:14387F marseille:2FAEE0 milan:FB090B monaco:E51B22
    napoli:12A0D7 olympiacos:CC0E22 paris_saint_germain:004170 porto:00428C psv_eindhoven:ED1C24 rangers:1B458F
    leipzig:DD0741 real_betis:0BB363 real_madrid:2B2F7D real_sociedad:0067B1 roma:8E1F2F shakhtar_donetsk:F26522
    slavia_prague:D4011D sporting:008057 stuttgart:E32219 union_st_gilloise:FFDD00 villarreal:FFE667`,
};
