// script.js

document.addEventListener('DOMContentLoaded', () => {

    // Navbar Scroll Effect
    const navbar = document.getElementById('navbar');

    window.addEventListener('scroll', () => {
        if (window.scrollY > 50) {
            navbar.classList.add('scrolled');
        } else {
            navbar.classList.remove('scrolled');
        }
    });

    // Mobile Menu Toggle
    const hamburger = document.getElementById('hamburger');
    const navLinks = document.querySelector('.nav-links');
    const navItems = document.querySelectorAll('.nav-links a');

    if (hamburger) {
        hamburger.addEventListener('click', () => {
            hamburger.classList.toggle('active');
            navLinks.classList.toggle('active');
        });
    }

    // Close mobile menu when a link is clicked
    navItems.forEach(item => {
        item.addEventListener('click', () => {
            hamburger.classList.remove('active');
            navLinks.classList.remove('active');
        });
    });

    // Intersection Observer for Scroll Reveal Animations
    const revealElements = document.querySelectorAll('.reveal');

    const revealOptions = {
        threshold: 0.15,
        rootMargin: "0px 0px -50px 0px"
    };

    const revealObserver = new IntersectionObserver((entries, observer) => {
        entries.forEach(entry => {
            if (!entry.isIntersecting) {
                return;
            } else {
                entry.target.classList.add('active');
                observer.unobserve(entry.target); // Unobserve to animate only once
            }
        });
    }, revealOptions);

    revealElements.forEach(el => {
        revealObserver.observe(el);
    });

});

// Admission Modal Logic
function openAdmissionModal(event) {
    if (event) event.preventDefault();
    document.getElementById('admissionModal').style.display = 'flex';
}

function closeAdmissionModal() {
    document.getElementById('admissionModal').style.display = 'none';
    document.getElementById('formFeedback').style.display = 'none';
    document.getElementById('admissionForm').reset();
}

async function submitAdmissionForm(event) {
    event.preventDefault();
    const btn = event.submitter;
    const btext = btn.innerText;
    btn.innerText = 'Submitting...';
    btn.disabled = true;

    const feedback = document.getElementById('formFeedback');

    const data = {
        parent_name: document.getElementById('parent-name').value,
        child_name: document.getElementById('child-name').value,
        age: document.getElementById('age').value,
        phone: document.getElementById('phone').value,
        grade: document.getElementById('grade').value,
        message: document.getElementById('message').value
    };

    try {
        const response = await fetch('/api/admissions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
        });
        const result = await response.json();

        if (result.success) {
            feedback.style.display = 'block';
            feedback.style.color = '#10B981';
            feedback.innerText = 'Application submitted successfully! We will contact you soon.';
            event.target.reset();
            setTimeout(closeAdmissionModal, 3000);
        } else {
            throw new Error(result.message);
        }
    } catch (error) {
        feedback.style.display = 'block';
        feedback.style.color = '#EF4444';
        feedback.innerText = 'Error submitting application. Please try again.';
    } finally {
        btn.innerText = btext;
        btn.disabled = false;
    }
}

// Event Gallery Logic
async function openEventGallery(eventId, title) {
    document.getElementById('publicGalleryTitle').innerText = title + ' Gallery';
    const grid = document.getElementById('publicGalleryGrid');
    grid.innerHTML = '<p>Loading gallery...</p>';
    document.getElementById('eventGalleryModal').style.display = 'flex';

    try {
        const res = await fetch(`/api/events/${eventId}/media`);
        const media = await res.json();

        grid.innerHTML = '';
        if (media.length === 0) {
            // Display a generic placeholder if no media is uploaded yet
            const placeholder = document.createElement('div');
            placeholder.className = 'gallery-item';
            placeholder.style = 'border-radius:12px; overflow:hidden; aspect-ratio:1; background:#000; position:relative; grid-column: 1/-1; max-width: 400px; margin: 0 auto; width: 100%;';
            placeholder.innerHTML = `<img src="https://images.unsplash.com/photo-1577896851231-70ef18881754?q=80&w=800&auto=format&fit=crop" style="width:100%; height:100%; object-fit:cover; position:absolute; inset:0;" alt="Event coming soon">
            <div style="position:absolute; bottom:0; left:0; right:0; background:rgba(0,0,0,0.7); color:white; padding:10px; text-align:center;">Media Coming Soon</div>`;
            grid.appendChild(placeholder);
            return;
        }

        media.forEach(m => {
            const el = document.createElement('div');
            el.className = 'gallery-item';
            el.style = 'border-radius:12px; overflow:hidden; aspect-ratio:1; background:#000; position:relative;';
            if (m.type === 'image') {
                el.innerHTML = `<img src="${m.url}" style="width:100%; height:100%; object-fit:cover; position:absolute; inset:0;">`;
            } else {
                el.innerHTML = `<video src="${m.url}" style="width:100%; height:100%; object-fit:cover; position:absolute; inset:0;" controls></video>`;
            }
            grid.appendChild(el);
        });
    } catch (e) {
        grid.innerHTML = '<p style="color:red; grid-column:1/-1;">Failed to load media. Please try again later.</p>';
    }
}

function closeEventGallery() {
    document.getElementById('eventGalleryModal').style.display = 'none';
}

// Load Dynamic Activities
async function loadDynamicActivities() {
    const grid = document.getElementById('dynamic-activities-grid');
    if (!grid) return;
    try {
        const res = await fetch('/api/events');
        const events = await res.json();
        if (events.length === 0) {
            grid.innerHTML = '<p style="text-align:center; grid-column:1/-1;">No upcoming events scheduled.</p>';
            return;
        }
        grid.innerHTML = events.map((ev, i) => `
                <div class="card reveal fade-up ${i > 0 ? 'delay-' + i : ''}" style="cursor: pointer;"
                    onclick="openEventGallery('${ev.id}', '${ev.title}')">
                    <div class="card-icon">${ev.title.includes('Day') ? '🇵🇰' : '🎊'}</div>
                    <h3>${ev.title}</h3>
                    <p>${new Date(ev.date).toLocaleDateString()} - Community event at Abdullah School.</p>
                </div>
            `).join('');

        // Re-trigger observer for new elements
        const newElements = grid.querySelectorAll('.reveal');
        newElements.forEach(el => revealObserver.observe(el));
    } catch (e) {
        console.error(e);
        grid.innerHTML = '<p style="text-align:center; grid-column:1/-1;">Check back later for activities.</p>';
    }
}
loadDynamicActivities();


// Fee Status Logic
function openPublicFeeModal() {
    document.getElementById('paymentModal').style.display = 'flex';
}

async function checkFeeStatus(e) {
    e.preventDefault();
    const studentId = document.getElementById('pay-roll-no').value;
    const studentName = document.getElementById('pay-student-name').value;
    const btn = e.target.querySelector('button');
    const ogText = btn.innerText;

    btn.innerText = 'Searching...';
    btn.disabled = true;

    try {
        const res = await fetch(`/api/students/${studentId}`);
        const data = await res.json();

        if (data.success && data.data.name.toLowerCase() === studentName.toLowerCase()) {
            document.getElementById('feeResultArea').style.display = 'block';
            document.getElementById('res-student-name').innerText = data.data.name;
            const historyList = document.getElementById('fee-history-list');
            historyList.innerHTML = data.data.fees.map(f => `
                <div style="padding:10px; display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #f1f5f9;">
                    <div>
                        <div style="font-weight:600;">${f.month} - ${f.fee_type}</div>
                        <div style="font-size:0.8rem; color:#64748B;">PKR ${f.amount} (${f.status})</div>
                    </div>
                    <button class="btn btn-sm" style="font-size:0.7rem;" onclick="printPublicChallan('${data.data.name}', '${data.data.id}', '${f.month}', '${f.fee_type}', ${f.amount})">Challan</button>
                </div>
            `).join('') || '<p>No fee records found.</p>';
        } else {
            alert('Student not found. Please check ID and Name.');
        }
    } catch (err) {
        alert('Error searching for record.');
    } finally {
        btn.innerText = ogText;
        btn.disabled = false;
    }
}

function printPublicChallan(name, id, month, type, amt) {
    document.getElementById('pc-name').innerText = name;
    document.getElementById('pc-id').innerText = id;
    document.getElementById('pc-month').innerText = month;
    document.getElementById('pc-type').innerText = type;
    document.getElementById('pc-amount').innerText = amt;
    document.getElementById('pc-date').innerText = new Date().toLocaleDateString();

    document.getElementById('publicPrintableChallan').style.display = 'block';
    window.print();
    document.getElementById('publicPrintableChallan').style.display = 'none';
}
