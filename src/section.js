import { cycle } from './physics.js';

// A one-cylinder technical section for browsers without a WebGL2 context.
export function section(host) {
  const canvas = document.createElement('canvas'),
    ctx = canvas.getContext('2d');
  host.replaceChildren(canvas);
  let c, p;
  function line(a, b, x, y, color, width = 1) {
    ctx.beginPath();
    ctx.moveTo(a, b);
    ctx.lineTo(x, y);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  return {
    update(config, point) {
      c = config;
      p = point;
    },
    draw(deg) {
      const w = host.clientWidth * 1.5,
        h = host.clientHeight * 1.5;
      if (canvas.width !== Math.floor(w) || canvas.height !== Math.floor(h)) {
        canvas.width = w;
        canvas.height = h;
      }
      const b = c.bore / 2,
        r = c.stroke / 2,
        d = c.rod + r,
        rad = (deg * Math.PI) / 180;
      if (c.layout === 'Rotary') {
        const R = c.rotorRadius,
          e = c.eccentricity,
          k = Math.min(w, h) / (2.55 * (R + e));
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, w, h);
        ctx.setTransform(k, 0, 0, k, w / 2, h / 2);
        ctx.beginPath();
        for (let i = 0; i <= 256; i++) {
          const a = (i * Math.PI) / 128;
          ctx.lineTo(R * Math.sin(a) - e * Math.sin(3 * a), -R * Math.cos(a) + e * Math.cos(3 * a));
        }
        ctx.lineWidth = 7;
        ctx.strokeStyle = '#b7bcca';
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,90,30,' + Math.min(0.75, 0.1 + cycle(c, p, deg).pressure / 100) + ')';
        ctx.fill();
        ctx.translate(e * Math.sin(rad), -e * Math.cos(rad));
        ctx.rotate(rad / 3);
        const pos = (i) => [
          R * Math.sin(((i * 2 + 1) * Math.PI) / 3),
          -R * Math.cos(((i * 2 + 1) * Math.PI) / 3),
        ];
        ctx.beginPath();
        ctx.moveTo(...pos(0));
        for (let i = 0; i < 3; i++) ctx.quadraticCurveTo(...pos(i + 0.5).map((a) => a * 0.83), ...pos(i + 1));
        ctx.fillStyle = '#626e7d';
        ctx.fill();
        ctx.strokeStyle = '#d6e1ed';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, R * 0.4, 0, 2 * Math.PI);
        ctx.fillStyle = '#1b1e23';
        ctx.fill();
        ctx.stroke();
        return;
      }
      if (c.layout === 'Opposed piston') {
        const data = cycle(c, p, deg),
          gap = c.stroke / (c.compression - 1);
        const k = Math.min(w / (c.bore + 120), h / (2 * (d + gap + 26 + r + 30)));
        ctx.setTransform(k, 0, 0, k, w / 2, h / 2);
        ctx.clearRect(-w / k, -h / k, (2 * w) / k, (2 * h) / k);
        ctx.fillStyle = 'rgba(255,102,48,' + Math.min(1, 0.09 + data.pressure / 95) + ')';
        const y = gap + data.travel;
        ctx.fillRect(-b, -y, b * 2, y * 2);
        for (const dir of [-1, 1]) {
          const port = c.stroke * (dir > 0 ? c.intakeWindow : c.exhaustWindow) * 0.01;
          for (const side of [1, -1]) {
            const x = (b + 4) * side,
              end = dir * (gap + c.stroke);
            line(x, 0, x, end - dir * port, '#88959f', 8);
            line(x, end, x, end + dir * 30, '#88959f', 8);
            line(
              x,
              end - (dir * port) / 2,
              x + side * 30,
              end - (dir * port) / 2,
              dir > 0 ? '#56d5e1' : '#ff9473',
              3,
            );
          }
          const center = dir * (gap + d + 13),
            xx = r * Math.sin(rad),
            zz = center - dir * r * Math.cos(rad);
          line(0, center, xx, zz, '#627484', 24);
          line(xx, zz, 0, dir * (y + 13), '#dcc096', 13);
          ctx.fillStyle = '#dee7ee';
          ctx.fillRect(-b + 1, dir * y, b * 2 - 2, dir * 29);
          for (let i = 0; i < 3; i++)
            line(-b, dir * (y + 4 + i * 3), b, dir * (y + 4 + i * 3), '#414950', 1.5);
        }
        return;
      }
      const k = Math.min(w / (c.bore + 120), h / (d + r + 135));
      ctx.setTransform(k, 0, 0, k, w / 2, h / 2 + k * (d / 2 - 12));
      ctx.clearRect(-w / k, -h / k, (w * 2) / k, (h * 2) / k);
      const s = cycle(c, p, deg),
        y = s.travel - d;
      ctx.fillStyle = 'rgba(255,102,48,' + Math.min(1, 0.09 + s.pressure / 95) + ')';
      ctx.fillRect(-b, -d - 24, 2 * b, s.travel + 10);
      for (const side of [-1, 1]) {
        line(side * (b + 4), -d - 22, side * (b + 4), -d + c.stroke + 18, '#88959f', 8);
        const v = -d - 24 + c.lift * (side === 1 ? s.exhaust : s.intake);
        line((side * b) / 2, v - 28, (side * b) / 2, v, '#b9c4cf', 4);
        line(side * b * 0.22, v, side * b * 0.78, v, side === 1 ? '#ff9473' : '#56d5e1', 4);
      }
      const x = r * Math.sin(rad),
        z = -r * Math.cos(rad);
      line(0, 0, x, z, '#627484', 24);
      line(x, z, 0, y, '#dcc096', 13);
      ctx.fillStyle = '#dee7ee';
      ctx.fillRect(-b + 1, y - 13, b * 2 - 2, 32);
      for (let i = 0; i < 3; i++) line(-b, y - 10 + i * 3, b, y - 10 + i * 3, '#414950', 1.5);
      for (const [a, t] of [
        [x, z],
        [0, y],
        [0, 0],
      ]) {
        ctx.beginPath();
        ctx.arc(a, t, 6, 0, 2 * Math.PI);
        ctx.fillStyle = '#33404e';
        ctx.fill();
        ctx.strokeStyle = '#e1e6eb';
        ctx.stroke();
      }
    },
    dispose() {
      canvas.remove();
    },
  };
}
