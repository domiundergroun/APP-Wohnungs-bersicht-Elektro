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
}
