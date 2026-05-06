const express = require('express');
const cors = require('cors');
const app = express();
const port = 3000; // RETURNING TO 3000 AS TRAEFIK IS LIKELY MAPPED TO THIS PORT

app.use(cors());

// --- ADDED CACHE CONTROL TO PREVENT OLD UI ISSUES ---
app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');
    next();
});

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;

const rev = (angle) => {
    let a = angle % 360;
    if (a < 0) a += 360;
    return a;
};

const getZodiacThai = (lon) => {
    const signs = ["เมษ", "พฤษภ", "เมถุน", "กรกฎ", "สิงห์", "กันย์", "ตุลย์", "พิจิก", "ธนู", "มังกร", "กุมภ์", "มีน"];
    const sIdx = Math.floor(lon / 30);
    return { sign: signs[sIdx], degree: (lon % 30).toFixed(2) };
};

const calculateChart = (dateObj, lat, lon) => {
    const jd = (dateObj.getTime() / 86400000) + 2440587.5;
    const n = jd - 2451545.0;
    const ay = 23.71;

    // Sun & Moon
    let sun_L = rev(280.460 + 0.9856474 * n);
    let sun_g = rev(357.528 + 0.9856003 * n);
    let sun_lon = rev(sun_L + 1.915 * Math.sin(sun_g * D2R) - ay);

    let moon_L = rev(218.316 + 13.176396 * n);
    let moon_M = rev(134.963 + 13.064993 * n);
    let moon_lon = rev(moon_L + 6.289 * Math.sin(moon_M * D2R) - ay);

    let rahu_L = rev(125.122 - 0.05295321 * n); 
    let rahu_lon = rev(rahu_L - ay);

    // --- ACCURATE SIDEREAL ASCENDANT CALCULATION ---
    const h = dateObj.getUTCHours();
    const m = dateObj.getUTCMinutes();
    const s = dateObj.getUTCSeconds();
    const ut = h + m/60 + s/3600;
    
    // Sidereal Time calculation involving longitude
    const T = n / 36525;
    let gst = rev((6.6460656 + 2400.0512617 * T + 1.0027379093 * ut) * 15);
    const lst = rev(gst + lon);
    
    const obl = (23.439291 - 0.0130042 * T) * D2R;
    const x = -Math.sin(lst * D2R);
    const y = Math.cos(lst * D2R) * Math.cos(obl) + Math.tan(lat * D2R) * Math.sin(obl);
    let asc_tropical = rev(Math.atan2(x, y) * R2D);
    let asc = rev(asc_tropical - ay);

    const planets_data = [
        { name: 'พุธ (๔)', L: 252.25, g: 149.47, v: 4.09233, e: 0.2056 },
        { name: 'ศุกร์ (๖)', L: 181.98, g: 50.65,  v: 1.60213, e: 0.0068 },
        { name: 'อังคาร (๓)', L: 355.45, g: 19.38,  v: 0.52402, e: 0.0934 },
        { name: 'พฤหัสบดี (๕)', L: 34.40,  g: 19.30,  v: 0.08308, e: 0.0484 },
        { name: 'เสาร์ (๗)', L: 49.94,  g: 317.02, v: 0.03348, e: 0.0542 }
    ];

    const chart = [
        { planet: 'ลัคนา (ล)', ...getZodiacThai(asc), lon: asc, isAsc: true },
        { planet: 'อาทิตย์ (๑)', ...getZodiacThai(sun_lon), lon: sun_lon },
        { planet: 'จันทร์ (๒)', ...getZodiacThai(moon_lon), lon: moon_lon },
        { planet: 'ราหู (๘)', ...getZodiacThai(rahu_lon), lon: rahu_lon }
    ];

    let mercLonResult = 0;
    planets_data.forEach(p => {
        let mean_lon = rev(p.L + p.v * n);
        let ma = rev(p.g + p.v * n);
        let plon = rev((mean_lon + (2 * p.e * Math.sin(ma * D2R)) * R2D) - ay);
        chart.push({ planet: p.name, ...getZodiacThai(plon), lon: plon });
        if(p.name.includes('พุธ')) mercLonResult = plon;
    });

    return { chart, mercLon: mercLonResult, natalAsc: asc };
};

app.get('/api/aspects', (req, res) => {
    const { date, time, lat, lon } = req.query;
    const birthday = new Date(`${date}T${time}:00`);
    const r_lat = parseFloat(lat) || 18.7883;
    const r_lon = parseFloat(lon) || 98.9853;

    const natalAsc = calculateChart(new Date(birthday.getTime() - 7*3600000), r_lat, r_lon).natalAsc;
    const history = [];
    const now = new Date();
    for(let i=0; i<30; i++) {
        const d = new Date(now.getTime() - (i * 86400000));
        const currentMerc = calculateChart(new Date(d.getTime() - 7*3600000), 18.78, 98.98).mercLon;
        let angle = Math.abs(currentMerc - natalAsc);
        if (angle > 180) angle = 360 - angle;
        history.push({ date: d.toISOString().split('T')[0], angle: parseFloat(angle.toFixed(2)) });
    }
    res.json(history.reverse());
});

app.get('/api/chart', (req, res) => {
    const { date, time, lat, lon } = req.query;
    const utc = new Date(new Date(`${date}T${time}:00`).getTime() - 7 * 3600000);
    const r_lat = parseFloat(lat) || 18.7883;
    const r_lon = parseFloat(lon) || 98.9853;
    res.json(calculateChart(utc, r_lat, r_lon));
});

app.get('/', (req, res) => {
    res.send(`<!DOCTYPE html><html><head><meta charset="utf-8"/><script src="https://cdn.jsdelivr.net/npm/chart.js"></script><style>body{font-family:sans-serif;background:#0f172a;color:#fff;padding:20px}.card{background:#1e293b;padding:20px;border-radius:12px;max-width:850px;margin:auto}table{width:100%;margin:20px 0;border-collapse:collapse}td,th{padding:10px;text-align:left;border-bottom:1px solid #334155}.asc{color:#fbbf24;font-weight:bold}#cBox{background:#fff;margin-top:20px;padding:10px;border-radius:8px;height:300px}input,button{width:100%;padding:10px;margin-bottom:10px;border-radius:5px;border:none}button{background:#0284c7;color:#fff;font-weight:bold;cursor:pointer}.legend{font-size:0.8em;color:#94a3b8;margin-bottom:10px;padding:10px;background:#0f172a;border-radius:5px;border-left:5px solid #fbbf24}.row{display:flex;gap:10px}</style></head>
    <body><div class="card"><h2>Astro Pro v3.2 (Precision Location) 🛡️</h2><div class="legend">วิเคราะห์มุมดาวพุธจร เทียบกับ ลัคนาเดิม ย้อนหลัง 30 วัน<br>สถานะ: รองรับพิกัดลองจิจูด/ละติจูดในการคำนวณลัคนาแบบเป๊ะๆ</div>
    <div class="row">
        <input type="date" id="d" value="1988-10-04"/>
        <input type="time" id="t" value="18:56"/>
    </div>
    <div class="row">
        <input type="text" id="lat" value="18.7883" placeholder="Latitude"/>
        <input type="text" id="lon" value="98.9853" placeholder="Longitude"/>
    </div>
    <button onclick="run()">อัปเดตข้อมูลและกราฟตามพิกัด</button><div id="r"></div><div id="cBox"><canvas id="c"></canvas></div></div>
    <script>
    let chartObj = null;
    async function run(){
        const date = document.getElementById('d').value;
        const time = document.getElementById('t').value;
        const lat = document.getElementById('lat').value;
        const lon = document.getElementById('lon').value;
        const rData = await (await fetch(\`/api/chart?date=\${date}&time=\${time}&lat=\${lat}&lon=\${lon}\`)).json();
        let h = '<table><tr><th>ดาว</th><th>ราศี</th><th>องศา</th></tr>';
        rData.chart.forEach(p => { h += '<tr class="'+(p.isAsc?'asc':'')+'"><td>'+p.planet+'</td><td>'+p.sign+'</td><td>'+p.degree+'°</td></tr>'; });
        document.getElementById('r').innerHTML = h + '</table>';
        const hData = await (await fetch(\`/api/aspects?date=\${date}&time=\${time}&lat=\${lat}&lon=\${lon}\`)).json();
        if(chartObj) chartObj.destroy();
        chartObj = new Chart(document.getElementById('c'), {
            type: 'line',
            data: { labels: hData.map(d=>d.date), datasets: [{ label: 'ห่างจากลัคนาเดิม (องศา)', data: hData.map(d=>d.angle), borderColor: '#0284c7', tension: 0.1 }] },
            options: { responsive: true, maintainAspectRatio: false }
        });
    }
    window.onload = run;
    </script></body></html>`);
});

app.listen(port, '0.0.0.0', () => console.log('Astro v3.0 ONLINE on port ' + port));
