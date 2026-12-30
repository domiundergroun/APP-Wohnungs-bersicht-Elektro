package de.raumstrom.app

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class ScanGeometryTest {
    private val eye = V3(2f, 1.5f, 1.5f)
    private fun aim(x: Float, y: Float, z: Float) = Ray(eye, V3(x - eye.x, y - eye.y, z - eye.z))
    private fun room() = ScanGeometry().apply { for (c in listOf(0f to 0f, 4f to 0f, 4f to 3f, 0f to 3f)) assertNull(addCorner(floorHit(aim(c.first, 0f, c.second))!!)); assertNull(addCorner(P2(0.1f, 0.1f))); height = 2.5f; }

    @Test fun ecken() { val g = room(); assertEquals(4, g.corners.size); assertEquals(ScanGeometry.Step.HEIGHT, g.step); assertEquals(4f, g.len(0), .001f); assertNull(g.floorHit(aim(2f, 2f, 0f))) }
    @Test fun hoehe() { val h = room().wallHit(aim(1f, 2.6f, 0f), 10f)!!; assertEquals(0, h.edge); assertEquals(2.6f, h.y, .001f); assertEquals(1f, h.off, .001f) }
    @Test fun naechsteWandZaehlt() { val h = room().wallHit(aim(4f, 1.05f, 2f), 2.5f)!!; assertEquals(1, h.edge); assertEquals(2f, h.off, .001f) }
    @Test fun fensterTuerDoseLampe() {
        val g = room(); g.step = ScanGeometry.Step.OBJECTS
        g.markOpening("fenster", g.wallHit(aim(1f, .9f, 0f), 2.5f)!!); assertNotNull(g.markOpening("fenster", g.wallHit(aim(1.1f, 1f, 0f), 2.5f)!!)); assertNull(g.markOpening("fenster", g.wallHit(aim(2f, 2.1f, 0f), 2.5f)!!))
        g.markOpening("tuer", g.wallHit(aim(4f, .05f, 1f), 2.5f)!!); g.markOpening("tuer", g.wallHit(aim(4f, 2f, 1.9f), 2.5f)!!)
        val s = g.wallHit(aim(0f, .3f, 1f), 2.5f)!!; g.addDevice(Device("steckdose", s.edge, s.off, s.y, P2(0f, 0f))); g.addDevice(Device("lampe", null, 0f, 0f, g.ceilingHit(aim(2.2f, 2.5f, 1.6f))!!))
        val j = JSONObject(g.toJson()); val o = j.getJSONArray("openings")
        assertEquals(150.0, o.getJSONObject(0).getDouble("off"), .2); assertEquals(120.0, o.getJSONObject(0).getDouble("h"), .2); assertEquals(0.0, o.getJSONObject(1).getDouble("sill"), 0.0); assertEquals(200.0, o.getJSONObject(1).getDouble("h"), .2)
        val d = j.getJSONArray("devices"); assertEquals(3, d.getJSONObject(0).getInt("edge")); assertEquals(200.0, d.getJSONObject(0).getDouble("off"), .2); assertEquals(220.0, d.getJSONObject(1).getDouble("x"), .2)
        g.undo(); g.undo(); g.undo(); assertEquals(1, g.openings.size); assertEquals(0, g.devices.size)
    }
    @Test fun einrasten() {
        val g = ScanGeometry(); val (p, s) = g.snapCorner(P2(3.95f, .06f), listOf(WallLine(P2(1f, 0f), 0f, 1f), WallLine(P2(4f, 2f), -1f, 0f))); assertTrue(s); assertEquals(4f, p.x, .001f); assertEquals(0f, p.z, .001f)
        g.addCorner(P2(0f, 0f)); g.addCorner(P2(4f, 0f)); val (q, r) = g.snapCorner(P2(4.1f, 3f), emptyList()); assertTrue(r); assertEquals(4f, q.x, .001f); assertFalse(g.snapCorner(P2(5f, 3f), emptyList()).second)
    }
    @Test fun ueberkreuzt() { val g = ScanGeometry(); listOf(P2(0f, 0f), P2(3f, 3f), P2(3f, 0f), P2(0f, 3f)).forEach { g.addCorner(it) }; assertNotNull(g.close()); assertEquals(ScanGeometry.Step.CORNERS, g.step) }
    @Test fun erkanntesUebernehmen() {
        val g = room(); g.step = ScanGeometry.Step.OBJECTS
        g.take(listOf(Found(0, 1f, 1.862f, 0f, 1.99f, "tuer", .9f), Found(1, .5f, 1.6f, .9f, 2.1f, "fenster", .9f), Found(2, .4f, 1.1f, 0f, 1.96f, "durchgang", .9f), Found(3, .3f, 2.1f, 0f, 2.2f, "durchgang", .9f)))
        assertEquals(listOf("tuer", "fenster", "tuer", "durchgang"), g.openings.map { it.type }); assertEquals(.885f, g.openings[0].w, .001f); assertEquals(2.01f, g.openings[0].h, .001f); assertEquals(1.431f, g.openings[0].off, .001f); assertEquals(.76f, g.openings[2].w, .001f)
        // Kante nachziehen und löschen
        val hit = WallHit(1, 1.68f, 1.5f, V3(0f, 0f, 0f)); val o = g.aimed(hit)!!; assertEquals("fenster", o.type); assertEquals(1, g.nearestSide(o, hit)); assertTrue(g.moveSide(o, hit)); assertEquals(1.18f, g.openings[1].w, .001f); assertEquals(.9f, g.openings[1].sill, .001f)
        assertNull(g.aimed(WallHit(1, 2.8f, 1.5f, V3(0f, 0f, 0f)))); g.remove(g.openings[3]); assertEquals(3, g.openings.size)
        // „Zurück“ nimmt nur eigene Markierungen zurück und führt dann zum Abfilmen
        g.addDevice(Device("aus", 0, 2f, 1.05f, P2(0f, 0f), "schalter")); assertEquals("schalter", JSONObject(g.toJson()).getJSONArray("devices").getJSONObject(0).getString("hz")); g.undo(); assertEquals(0, g.devices.size); assertEquals(3, g.openings.size); g.undo(); assertEquals(ScanGeometry.Step.WALLS, g.step); g.undo(); assertEquals(ScanGeometry.Step.HEIGHT, g.step)
    }
    @Test fun normmasse() {
        assertEquals(.885f, ScanGeometry.normDoor(.86f, 1.985f)!!.first, 0f); assertEquals(.885f, ScanGeometry.normDoor(.985f, 2.06f)!!.first, 0f); assertEquals(1.01f, ScanGeometry.normDoor(.985f, 1.985f)!!.first, 0f); assertEquals(.885f, ScanGeometry.normDoor(.81f, 1.975f)!!.first, 0f); assertNull(ScanGeometry.normDoor(.72f, 1.9f)); assertNull(ScanGeometry.normDoor(.93f, 2.1f))
        val std = mapOf("dose" to 30f, "schalter" to 105f, "arbeit" to 115f); assertEquals("dose", ScanGeometry.stdHeight(.38f, std)!!.first); assertEquals("schalter", ScanGeometry.stdHeight(1.02f, std)!!.first); assertEquals("arbeit", ScanGeometry.stdHeight(1.17f, std)!!.first)
        val g = room(); g.take(listOf(Found(0, 1f, 1.885f, 0f, 2.01f, "tuer", .9f))); assertEquals(2.035f, g.stdOffset(0, 2.0f, 1.05f, .15f, .15f)!!, .002f); assertNull(g.stdOffset(0, 2.2f, 1.05f, .15f, .15f)); assertEquals(3.85f, g.stdOffset(0, 3.9f, .3f, .15f, .15f)!!, .001f)
    }
}

class ShotTest {
    @Test fun farbenUndHalbesBild() {
        // Rot (YUV 76, 85, 255) links, Weiß rechts
        val w = 1200; val h = 4; val y = ByteArray(w * h) { if (it % w < 600) 76 else -1 }; val u = ByteArray(600 * 2) { if (it % 600 < 300) 85 else -128 }; val v = ByteArray(600 * 2) { if (it % 600 < 300) -1 else -128 }
        val s = WallScanner.Shot(w, h, y, u, v); val c = s.rgb(10f, 1f); assertEquals(254, c shr 16, 3); assertTrue(c and 0xffff in 0..0x0303); assertEquals(0xFFFFFF, s.rgb(1100f, 3f))
        val l = s.luma(); assertEquals(600, l.w); assertEquals(76f, l.at(100f, 1f), .01f); assertEquals(255f, l.at(500f, 1f), .01f)
    }
    private fun assertEquals(a: Int, b: Int, d: Int) = assertTrue("$a $b", kotlin.math.abs(a - b) <= d)
}
