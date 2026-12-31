package com.kvartira.ai.data

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper

class ApartmentDb(context: Context) :
    SQLiteOpenHelper(context.applicationContext, "kvartira.db", null, 2) {

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            """CREATE TABLE apartments(
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                source TEXT NOT NULL,
                rooms INTEGER NOT NULL,
                district TEXT,
                address TEXT,
                price INTEGER NOT NULL,
                area REAL,
                floor_i INTEGER,
                floors_t INTEGER,
                description TEXT,
                features TEXT,
                url TEXT,
                updated INTEGER
            )"""
        )
        db.execSQL(
            """CREATE TABLE favorites(
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                apt_id INTEGER UNIQUE,
                created INTEGER
            )"""
        )
        db.execSQL(
            """CREATE TABLE history(
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                text TEXT,
                created INTEGER
            )"""
        )
        // Демо-данных нет: объявления появляются только после загрузки с площадок
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        if (oldVersion < 2) {
            // v1 содержала захардкоженную демо-базу с выдуманными объявлениями — удаляем её
            db.execSQL("DELETE FROM favorites")
            db.execSQL("DELETE FROM apartments")
        }
    }

    private fun insert(db: SQLiteDatabase, a: Apartment) {
        val cv = ContentValues().apply {
            put("source", a.source)
            put("rooms", a.rooms)
            put("district", a.district)
            put("address", a.address)
            put("price", a.price)
            put("area", a.area)
            put("floor_i", a.floor)
            put("floors_t", a.totalFloors)
            put("description", a.description)
            put("features", a.features.joinToString(","))
            put("url", a.url)
            put("updated", a.updatedAt)
        }
        db.insert("apartments", null, cv)
    }

    @Synchronized
    fun insertScraped(list: List<Apartment>) {
        val db = writableDatabase
        for (a in list) {
            val existing = db.query(
                "apartments", arrayOf("id"), "url = ? AND source = ?",
                arrayOf(a.url, a.source), null, null, null
            ).use { it.moveToFirst() }
            if (!existing) insert(db, a.copy(id = 0))
        }
    }

    fun getById(id: Long): Apartment? {
        val db = readableDatabase
        return db.query("apartments", null, "id = ?", arrayOf(id.toString()), null, null, null).use { c ->
            if (c.moveToFirst()) rowToApartment(c) else null
        }
    }

    fun getFavorites(): List<Apartment> {
        val db = readableDatabase
        return db.rawQuery(
            "SELECT a.* FROM apartments a INNER JOIN favorites f ON f.apt_id = a.id ORDER BY f.created DESC", null
        ).use { c ->
            buildList {
                while (c.moveToNext()) add(rowToApartment(c))
            }
        }
    }

    @Synchronized
    fun toggleFavorite(aptId: Long, on: Boolean) {
        val db = writableDatabase
        if (on) {
            db.execSQL("INSERT OR IGNORE INTO favorites(apt_id, created) VALUES (?, ?)", arrayOf(aptId, System.currentTimeMillis()))
        } else {
            db.delete("favorites", "apt_id = ?", arrayOf(aptId.toString()))
        }
    }

    fun isFavorite(aptId: Long): Boolean {
        val db = readableDatabase
        return db.query("favorites", arrayOf("id"), "apt_id = ?", arrayOf(aptId.toString()), null, null, null).use { it.count > 0 }
    }

    @Synchronized
    fun addHistory(text: String) {
        val cv = ContentValues().apply {
            put("text", text)
            put("created", System.currentTimeMillis())
        }
        writableDatabase.insert("history", null, cv)
        writableDatabase.execSQL("DELETE FROM history WHERE id NOT IN (SELECT id FROM history ORDER BY id DESC LIMIT 50)")
    }

    fun getHistory(): List<String> {
        val db = readableDatabase
        return db.rawQuery("SELECT text FROM history ORDER BY id DESC LIMIT 50", null).use { c ->
            buildList {
                while (c.moveToNext()) add(c.getString(0))
            }
        }
    }

    fun search(criteria: Criteria): List<Match> {
        val all = readAll()
        val r = criteria.rooms
        val mp = criteria.maxPrice
        val ds = criteria.district
        val ed = criteria.excludeDistrict
        val mnA = criteria.minArea
        val mxA = criteria.maxArea
        val src = criteria.source
        val maxScore = 3 + 3 + 2 + minOf(4, criteria.keywords.size) + (if (src != null) 1 else 0)
        return all.mapNotNull { a ->
            var sc = 0
            if (ed != null && a.district.equals(ed, true)) {
                return@mapNotNull null
            }
            if (r != null && a.rooms == r) sc += 3
            if (mp != null) {
                if (a.price <= mp) sc += 3
                else if (a.price <= (mp * 1.2)) sc += 1
            }
            if (ds != null && a.district.equals(ds, true)) sc += 2
            if (mnA != null && a.area >= mnA) sc += 1
            if (mxA != null && a.area <= mxA) sc += 1
            criteria.keywords.forEach { kw ->
                val kwLower = kw.lowercase()
                if (a.description.lowercase().contains(kwLower) || a.features.any { it.lowercase().contains(kwLower) }) sc += 1
            }
            if (src != null && a.source.equals(src, true)) sc += 1
            if (sc > 0) Match(a, sc, maxScore) else null
        }.sortedWith(
            compareByDescending<Match> { it.score }.thenByDescending { it.apartment.updatedAt }
        )
    }

    fun readAll(): List<Apartment> {
        val db = readableDatabase
        return db.query("apartments", null, null, null, null, null, "price ASC").use { c ->
            buildList {
                while (c.moveToNext()) add(rowToApartment(c))
            }
        }
    }

    private fun rowToApartment(c: android.database.Cursor): Apartment = Apartment(
        id = c.getLong(c.getColumnIndexOrThrow("id")),
        source = c.getString(c.getColumnIndexOrThrow("source")),
        rooms = c.getInt(c.getColumnIndexOrThrow("rooms")),
        district = c.getString(c.getColumnIndexOrThrow("district")) ?: "",
        address = c.getString(c.getColumnIndexOrThrow("address")) ?: "",
        price = c.getLong(c.getColumnIndexOrThrow("price")),
        area = c.getDouble(c.getColumnIndexOrThrow("area")),
        floor = c.getInt(c.getColumnIndexOrThrow("floor_i")),
        totalFloors = c.getInt(c.getColumnIndexOrThrow("floors_t")),
        description = c.getString(c.getColumnIndexOrThrow("description")) ?: "",
        features = (c.getString(c.getColumnIndexOrThrow("features")) ?: "").split(",").filter { it.isNotBlank() },
        url = c.getString(c.getColumnIndexOrThrow("url")) ?: "",
        updatedAt = c.getLong(c.getColumnIndexOrThrow("updated"))
    )
}