/*
 * Symbiote Cicada
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.clock;

/** World clock cities, offline. Times come from the phone's own time zone data. */
final class Cities {
    private Cities() {}

    /** name, country, time zone id */
    static final String[][] ALL = {
            {"Abu Dhabi", "United Arab Emirates", "Asia/Dubai"}, {"Accra", "Ghana", "Africa/Accra"},
            {"Addis Ababa", "Ethiopia", "Africa/Addis_Ababa"}, {"Amsterdam", "Netherlands", "Europe/Amsterdam"},
            {"Anchorage", "United States", "America/Anchorage"}, {"Athens", "Greece", "Europe/Athens"},
            {"Atlanta", "United States", "America/New_York"}, {"Auckland", "New Zealand", "Pacific/Auckland"},
            {"Bangkok", "Thailand", "Asia/Bangkok"}, {"Barcelona", "Spain", "Europe/Madrid"},
            {"Beijing", "China", "Asia/Shanghai"}, {"Berlin", "Germany", "Europe/Berlin"},
            {"Bogota", "Colombia", "America/Bogota"}, {"Boston", "United States", "America/New_York"},
            {"Brussels", "Belgium", "Europe/Brussels"}, {"Buenos Aires", "Argentina", "America/Argentina/Buenos_Aires"},
            {"Cairo", "Egypt", "Africa/Cairo"}, {"Cape Town", "South Africa", "Africa/Johannesburg"},
            {"Caracas", "Venezuela", "America/Caracas"}, {"Charlotte", "United States", "America/New_York"},
            {"Chicago", "United States", "America/Chicago"}, {"Copenhagen", "Denmark", "Europe/Copenhagen"},
            {"Dakar", "Senegal", "Africa/Dakar"}, {"Dallas", "United States", "America/Chicago"},
            {"Delhi", "India", "Asia/Kolkata"}, {"Denver", "United States", "America/Denver"},
            {"Detroit", "United States", "America/Detroit"}, {"Dhaka", "Bangladesh", "Asia/Dhaka"},
            {"Dubai", "United Arab Emirates", "Asia/Dubai"}, {"Dublin", "Ireland", "Europe/Dublin"},
            {"Halifax", "Canada", "America/Halifax"}, {"Havana", "Cuba", "America/Havana"},
            {"Helsinki", "Finland", "Europe/Helsinki"}, {"Hong Kong", "China", "Asia/Hong_Kong"},
            {"Honolulu", "United States", "Pacific/Honolulu"}, {"Houston", "United States", "America/Chicago"},
            {"Istanbul", "Türkiye", "Europe/Istanbul"}, {"Jakarta", "Indonesia", "Asia/Jakarta"},
            {"Jerusalem", "Israel", "Asia/Jerusalem"}, {"Johannesburg", "South Africa", "Africa/Johannesburg"},
            {"Kampala", "Uganda", "Africa/Kampala"}, {"Karachi", "Pakistan", "Asia/Karachi"},
            {"Kingston", "Jamaica", "America/Jamaica"}, {"Kinshasa", "DR Congo", "Africa/Kinshasa"},
            {"Kuala Lumpur", "Malaysia", "Asia/Kuala_Lumpur"}, {"Lagos", "Nigeria", "Africa/Lagos"},
            {"Las Vegas", "United States", "America/Los_Angeles"}, {"Lima", "Peru", "America/Lima"},
            {"Lisbon", "Portugal", "Europe/Lisbon"}, {"London", "United Kingdom", "Europe/London"},
            {"Los Angeles", "United States", "America/Los_Angeles"}, {"Madrid", "Spain", "Europe/Madrid"},
            {"Manila", "Philippines", "Asia/Manila"}, {"Mexico City", "Mexico", "America/Mexico_City"},
            {"Miami", "United States", "America/New_York"}, {"Montreal", "Canada", "America/Toronto"},
            {"Moscow", "Russia", "Europe/Moscow"}, {"Mumbai", "India", "Asia/Kolkata"},
            {"Nairobi", "Kenya", "Africa/Nairobi"}, {"Nassau", "Bahamas", "America/Nassau"},
            {"New Orleans", "United States", "America/Chicago"}, {"New York", "United States", "America/New_York"},
            {"Oslo", "Norway", "Europe/Oslo"}, {"Paris", "France", "Europe/Paris"},
            {"Phoenix", "United States", "America/Phoenix"}, {"Port-au-Prince", "Haiti", "America/Port-au-Prince"},
            {"Port of Spain", "Trinidad and Tobago", "America/Port_of_Spain"}, {"Prague", "Czechia", "Europe/Prague"},
            {"Reykjavik", "Iceland", "Atlantic/Reykjavik"}, {"Rio de Janeiro", "Brazil", "America/Sao_Paulo"},
            {"Riyadh", "Saudi Arabia", "Asia/Riyadh"}, {"Rome", "Italy", "Europe/Rome"},
            {"San Francisco", "United States", "America/Los_Angeles"}, {"San Juan", "Puerto Rico", "America/Puerto_Rico"},
            {"Santiago", "Chile", "America/Santiago"}, {"Santo Domingo", "Dominican Republic", "America/Santo_Domingo"},
            {"Sao Paulo", "Brazil", "America/Sao_Paulo"}, {"Seattle", "United States", "America/Los_Angeles"},
            {"Seoul", "South Korea", "Asia/Seoul"}, {"Shanghai", "China", "Asia/Shanghai"},
            {"Singapore", "Singapore", "Asia/Singapore"}, {"Stockholm", "Sweden", "Europe/Stockholm"},
            {"Sydney", "Australia", "Australia/Sydney"}, {"Taipei", "Taiwan", "Asia/Taipei"},
            {"Tokyo", "Japan", "Asia/Tokyo"}, {"Toronto", "Canada", "America/Toronto"},
            {"Vancouver", "Canada", "America/Vancouver"}, {"Vienna", "Austria", "Europe/Vienna"},
            {"Warsaw", "Poland", "Europe/Warsaw"}, {"Washington, DC", "United States", "America/New_York"},
            {"Zurich", "Switzerland", "Europe/Zurich"},
    };

    /** Entries are stored as "Name|tz" so two cities in one zone stay apart. */
    static String key(String[] c) { return c[0] + "|" + c[2]; }
    static String name(String key) { int i = key.indexOf('|'); return i < 0 ? key : key.substring(0, i); }
    static String zone(String key) { int i = key.indexOf('|'); return i < 0 ? key : key.substring(i + 1); }
}
