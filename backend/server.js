const express = require('express');
const os = require('os');
const { exec } = require('child_process');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = 3000;

app.use(cors());
app.use(express.static(path.join(__dirname, 'public')));

// Helper to calculate CPU usage accurately over a short interval
function getCpuUsage() {
    return new Promise((resolve) => {
        const startMeasure = getCpuAverage();
        
        // Sample CPU ticks over 500ms
        setTimeout(() => {
            const endMeasure = getCpuAverage();
            const idleDifference = endMeasure.idle - startMeasure.idle;
            const totalDifference = endMeasure.total - startMeasure.total;
            
            const percentage = 100 - Math.floor((100 * idleDifference) / totalDifference);
            resolve(percentage);
        }, 500);
    });
}

function getCpuAverage() {
    const cpus = os.cpus();
    let totalIdle = 0;
    let totalTick = 0;

    for (let i = 0; i < cpus.length; i++) {
        const cpu = cpus[i];
        for (const type in cpu.times) {
            totalTick += cpu.times[type];
        }
        totalIdle += cpu.times.idle;
    }

    return {
        idle: totalIdle / cpus.length,
        total: totalTick / cpus.length
    };
}

// Helper to fetch top 15 processes by CPU usage
// Check if UNIX system is BSD or Linux
function getProcesses() {
    return new Promise((resolve, reject) => {
        const isMac = process.platform === 'darwin';
        const cmd = isMac
            ? 'ps -eo pid,user,%cpu,%mem,comm'
            : 'ps -eo pid,user,%cpu,%mem,comm --sort=-%cpu';

        exec(cmd, { maxBuffer: 1024 * 1024 * 4 }, (error, stdout, stderr) => {
            if (error) {
                return reject(stderr || error.message);
            }

            const lines = stdout.trim().split('\n');
            lines.shift(); // Remove header row

            const processes = lines
                .map(line => {
                    const match = line.trim().match(/^(\d+)\s+(\S+)\s+([\d.]+)\s+([\d.]+)\s+(.+)$/);
                    if (!match) return null;
                    return {
                        pid: match[1],
                        user: match[2],
                        cpu: match[3],
                        mem: match[4],
                        command: match[5].trim()
                    };
                })
                .filter(Boolean)
                .sort((a, b) => parseFloat(b.cpu) - parseFloat(a.cpu))
                .slice(0, 15);

            resolve(processes);
        });
    });
}

// API Endpoint
app.get('/api/stats', async (req, res) => {
    try {
        const [cpuUsage, processes] = await Promise.all([
            getCpuUsage(),
            getProcesses()
        ]);

        const totalMem = (os.totalmem() / (1024 ** 3)).toFixed(2);
        const freeMem = (os.freemem() / (1024 ** 3)).toFixed(2);
        const usedMem = (totalMem - freeMem).toFixed(2);

        res.json({
            hostname: os.hostname(),
            uptime: os.uptime(),
            cpuUsage,
            memory: {
                total: totalMem,
                used: usedMem,
                percentage: Math.round((usedMem / totalMem) * 100)
            },
            processes
        });
    } catch (err) {
        res.status(500).json({ error: 'Failed to retrieve server stats', details: err });
    }
});

app.listen(PORT, '127.0.0.1', () => {
    console.log(`Server monitor running at http://127.0.0.1:${PORT}`);
});
